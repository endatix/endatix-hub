"use server";

import { requirePlatformAdmin } from "@/features/platform-admin/server";
import { EndatixApi } from "@/lib/endatix-api";
import { isPreconditionFailed } from "@/lib/endatix-api/shared/api-result";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";
import { Result, type ResultType } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { isLegalDocumentKind } from "../shared/legal-document-kind";
import { readLegalDraft } from "../shared/read-legal-draft.server";

const FAILED = "Could not save the draft.";
const LOG = {
  fallbackMessage: FAILED,
  logMessage: "Saving a legal document draft failed.",
  loggerName: "legal.draft",
};

export interface SavedDraft {
  /** conflict: nothing was written; `document` holds what the other admin saved. */
  status: "saved" | "conflict";
  document: LegalDocumentDetail;
}

/** Saves a platform admin's draft over the version they read. */
export async function saveLegalDraftAction(
  kind: LegalDocumentKind,
  markdown: string,
  version: string,
): Promise<ResultType<SavedDraft>> {
  const session = await requirePlatformAdmin();
  if (!isLegalDocumentKind(kind) || !(await termsAcceptanceEnabled()))
    return Result.error(FAILED);

  const { legal } = new EndatixApi(session.accessToken);
  return toSavedDraft(
    legal,
    kind,
    await legal.saveDraft(kind, markdown, version),
  );
}

/** A refused write is followed by a read, so the admin sees what the other one saved. */
async function toSavedDraft(
  legal: EndatixApi["legal"],
  kind: LegalDocumentKind,
  written: Awaited<ReturnType<EndatixApi["legal"]["saveDraft"]>>,
): Promise<ResultType<SavedDraft>> {
  const conflict = isPreconditionFailed(written);
  const result = toResult(
    conflict ? await readLegalDraft(legal, kind) : written,
    LOG,
  );
  if (Result.isError(result)) return result;

  return Result.success({
    status: conflict ? "conflict" : "saved",
    document: result.value,
  });
}
