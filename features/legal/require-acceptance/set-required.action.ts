"use server";

import type { LegalDocumentDetail } from "@/lib/endatix-api/legal/types";
import { Result, type ResultType } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import {
  readLegalDraft,
  withPublishedText,
} from "../shared/read-legal-draft.server";
import { requireLegalAdmin } from "../shared/require-legal-admin.server";

const FAILED = "Could not change whether Terms are required.";

const UNREAD =
  "The change was saved, but the page could not be refreshed. Reload it.";

export interface RequiredOutcome {
  /** Where the document stands now; missing when it could not be read. */
  document?: LegalDocumentDetail;
  /** Why the switch did not move. */
  message?: string;
}

/** Only Terms can be required. Writing the value they already have is safe to repeat. */
export async function setTermsRequiredAction(
  required: boolean,
  version: string,
): Promise<ResultType<RequiredOutcome>> {
  const admin = await requireLegalAdmin("terms", FAILED);
  if (Result.isError(admin)) return admin;
  const { legal } = admin.value;

  const written = await legal.setRequired("terms", required, version);
  if (written.success) {
    const read = await withPublishedText(legal, written.data);
    return Result.success(
      read.success ? { document: read.data } : { message: UNREAD },
    );
  }

  // The answer may have been lost, or the document moved: read where it stands.
  const read = await readLegalDraft(legal, "terms");
  const document = read.success ? read.data : undefined;
  if (document?.required === required) return Result.success({ document });

  const failure = toResult(written, {
    fallbackMessage: FAILED,
    logMessage: "Changing whether Terms are required failed.",
    loggerName: "legal.required",
  });
  return Result.success({
    document,
    message: Result.isError(failure) ? failure.message : FAILED,
  });
}
