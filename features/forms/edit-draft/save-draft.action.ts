"use server";

import { canonicalSurvey } from "@endatix/survey-journal/hash";
import type { EndatixApi } from "@/lib/endatix-api";
import type { DraftAcknowledgement } from "@/lib/endatix-api/forms/draft-types";
import { staleDraft } from "@/lib/endatix-api/forms/drafts";
import {
  isAuthError,
  isNetworkError,
  isPreconditionFailed,
  isValidationError,
  type ApiError,
} from "@/lib/endatix-api/shared/api-result";
import { toResult } from "@/lib/result";
import type {
  DraftWrite,
  WriteResult,
} from "@/lib/survey-features/draft-autosave/controller";
import { editorDrafts } from "./draft-access.server";

type Drafts = EndatixApi["forms"]["drafts"];
type Saved = { formId: string; request: DraftWrite };

/** An autosave's reply names the new head without its survey; the editor already holds that. */
export type DraftSaveReply =
  | WriteResult
  | { kind: "acknowledged"; acknowledgement: DraftAcknowledgement };

function sameSurvey(left: string, right: string) {
  try {
    return canonicalSurvey(left) === canonicalSurvey(right);
  } catch {
    return false;
  }
}

function failure(error: ApiError): WriteResult {
  toResult(error, {
    loggerName: "forms.draft",
    logMessage: "Draft save failed.",
  });
  const { message, details } = error.error;
  if (isValidationError(error) && details?.statusCode === 400)
    return { kind: "rejected", message };
  if (isAuthError(error)) return { kind: "auth", message };
  return { kind: isNetworkError(error) ? "offline" : "error", message };
}

/**
 * The API does not remember save numbers, so a retry after a lost reply is refused as stale. When
 * the draft already holds exactly this survey the save did land, and its version is adopted.
 */
async function reconciled(
  drafts: Drafts,
  { formId, request }: Saved,
  refused: ApiError,
): Promise<WriteResult> {
  let head = staleDraft(refused);
  if (!head) {
    const read = await drafts.get(formId);
    if (!read.success) return failure(read);
    head = read.data;
  }
  const landed = sameSurvey(head.jsonData, request.jsonData);
  return { kind: landed ? "saved" : "stale", head };
}

/** Saves one editor write to the form's draft. The live form does not change. */
export async function saveDraftAction(
  formId: string,
  scope: string,
  request: DraftWrite,
): Promise<DraftSaveReply> {
  const access = await editorDrafts(formId, scope);
  if (!("drafts" in access)) return access;
  const { drafts } = access;
  const { version, baselineToken, jsonData, batch } = request;
  const observed = { version, baselineToken };
  const saved = batch
    ? await drafts.append(formId, observed, batch)
    : await drafts.replace(formId, observed, jsonData);
  if (!saved.success) {
    return isPreconditionFailed(saved)
      ? reconciled(drafts, { formId, request }, saved)
      : failure(saved);
  }
  if ("jsonData" in saved.data) return { kind: "saved", head: saved.data };
  if (saved.data.saveNo !== batch?.saveNo)
    return { kind: "error", message: "The server did not confirm this save." };
  return { kind: "acknowledged", acknowledgement: saved.data };
}
