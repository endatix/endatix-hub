"use server";

import { revalidatePath } from "next/cache";
import { Permissions } from "@/features/auth/authorization";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  AcknowledgedFindingProof,
  FormPublication,
} from "@/lib/endatix-api/forms/publication-types";
import {
  publicationUnavailable,
  runningPublicationId,
} from "@/lib/endatix-api/forms/publications";
import {
  isNetworkError,
  type ApiError,
} from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import {
  designerForms,
  movedDraft,
  type Refused,
} from "../edit-draft/designer-access.server";

/** What the server answered a start with. `running` names an unfinished publication to follow instead. */
export type StartReply =
  | { kind: "run"; run: FormPublication }
  | { kind: "running"; id: string }
  | { kind: "stale"; head: FormDraft }
  /** `mayHaveStarted`: nothing says that this start was turned away. */
  | { kind: "retry"; afterSeconds?: number; mayHaveStarted?: boolean }
  | Refused;

/** `unknown` is a read that failed: it says nothing about the publication. */
export type ReadReply =
  | { kind: "run"; run: FormPublication }
  | { kind: "unknown" }
  | Refused;

const NO_GRANT = "You don't have permission to publish this form.";

function refused(error: ApiError, fallbackMessage: string): Refused {
  const failure = toResult(error, {
    fallbackMessage,
    logMessage: "Form publication request failed.",
    loggerName: "forms.publish",
  });
  return {
    kind: "failed",
    message: Result.isError(failure) ? failure.message : fallbackMessage,
  };
}

function startRefusal(error: ApiError): StartReply {
  const id = runningPublicationId(error);
  if (id) return { kind: "running", id };
  const busy = publicationUnavailable(error);
  // Without a clear answer the start may have been admitted; sending the same one again is safe.
  if (
    busy ||
    isNetworkError(error) ||
    (error.error.details?.statusCode ?? 0) >= 500
  ) {
    return busy && busy.code !== "publication_unconfirmed"
      ? { kind: "retry", afterSeconds: busy.retryAfter }
      : { kind: "retry", mayHaveStarted: true };
  }
  return refused(error, "Could not publish the form.");
}

/** Starts publishing exactly the observed draft; follow the run with `readPublicationAction`. */
export async function startPublicationAction(
  formId: string,
  observed: DraftObservation,
  acknowledgedFindingProofs: AcknowledgedFindingProof[],
  note?: string,
): Promise<StartReply> {
  const access = await designerForms(Permissions.Forms.Publish, NO_GRANT);
  if (!("forms" in access)) return access;
  const started = await access.forms.publications.start(formId, observed, {
    acknowledgedFindingProofs,
    note,
  });
  if (started.success) return { kind: "run", run: started.data };
  const head = await movedDraft(access.forms, formId, started);
  return head ? { kind: "stale", head } : startRefusal(started);
}

function readRefusal(error: ApiError): ReadReply {
  const status = error.error.details?.statusCode ?? 0;
  const isFinal = status >= 400 && status < 500 && status !== 429;
  return isFinal
    ? refused(error, "Could not follow the publication.")
    : { kind: "unknown" };
}

export async function readPublicationAction(
  formId: string,
  publicationId: string,
): Promise<ReadReply> {
  const access = await designerForms(Permissions.Forms.Publish, NO_GRANT);
  if (!("forms" in access)) return access;
  const read = await access.forms.publications.get(formId, publicationId);
  if (!read.success) return readRefusal(read);
  // Not the designer: it reads its draft itself, and rendering it again could cost the open canvas.
  if (read.data.completedAt && read.data.committedAt) {
    revalidatePath("/(main)/forms");
    revalidatePath(`/(main)/forms/${formId}`);
  }
  return { kind: "run", run: read.data };
}

/** The form's unfinished publication, if one is known: publishing works without it, so a failed read says nothing. */
export async function findRunningPublicationAction(
  formId: string,
): Promise<FormPublication | undefined> {
  const access = await designerForms(Permissions.Forms.Publish, NO_GRANT);
  if (!("forms" in access)) return undefined;
  const running = await access.forms.publications.running(formId);
  return running.success ? (running.data ?? undefined) : undefined;
}
