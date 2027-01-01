"use server";

import {
  ApiErrorType,
  type ApiError,
} from "@/lib/endatix-api/shared/api-result";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import { Result, type ResultType } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { requireLegalAdmin } from "../shared/require-legal-admin.server";
import type { PublicationAttempt, PublicationOutcome } from "./publication";
import { reconcilePublication } from "./reconcile-publication.server";

const FAILED = "Could not publish the draft.";
const LOG = {
  fallbackMessage: FAILED,
  logMessage: "Publishing a legal document failed.",
  loggerName: "legal.publish",
};

/** The errors after which the API may or may not have published. */
const UNANSWERED = new Set([
  ApiErrorType.PreconditionFailed,
  ApiErrorType.NetworkError,
  ApiErrorType.ServerError,
  ApiErrorType.JsonParseError,
  ApiErrorType.UnknownError,
]);

/** The attempt comes from the browser, and its number goes into an API path. */
const namesAVersion = ({ publishedNumber }: PublicationAttempt) =>
  Number.isInteger(publishedNumber) && publishedNumber >= 0;

function refusal(error: ApiError): PublicationOutcome {
  const result = toResult(error, LOG);
  return {
    status: "refused",
    message: Result.isError(result) ? result.message : FAILED,
  };
}

/** Publishes the reviewed draft once; it is never sent again on its own. */
export async function publishLegalDraftAction(
  kind: LegalDocumentKind,
  attempt: PublicationAttempt,
): Promise<ResultType<PublicationOutcome>> {
  const admin = await requireLegalAdmin(kind, FAILED);
  if (Result.isError(admin)) return admin;
  if (!namesAVersion(attempt)) return Result.error(FAILED);

  const published = await admin.value.legal.publish(kind, attempt);
  if (published.success) {
    return Result.success({
      status: "published",
      // Publishing clears the draft; the text to edit is now the reviewed one.
      document: { ...published.data, draftMarkdown: attempt.markdown },
    });
  }

  // Mapped first: mapping is what logs the failure, also one that is then read back.
  const refused = refusal(published);
  return Result.success(
    UNANSWERED.has(published.error.type)
      ? await reconcilePublication(admin.value, kind, attempt)
      : refused,
  );
}

/** For a publish whose answer never reached the browser. */
export async function checkPublicationAction(
  kind: LegalDocumentKind,
  attempt: PublicationAttempt,
): Promise<ResultType<PublicationOutcome>> {
  const admin = await requireLegalAdmin(kind, FAILED);
  if (Result.isError(admin)) return admin;
  if (!namesAVersion(attempt)) return Result.error(FAILED);

  return Result.success(await reconcilePublication(admin.value, kind, attempt));
}
