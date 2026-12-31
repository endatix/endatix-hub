"use server";

import type { LegalVersionsPage } from "@/lib/endatix-api/legal/legal";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import { Result, type ResultType } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { requireLegalAdmin } from "../shared/require-legal-admin.server";

const FAILED = "Could not load the history.";

/** One page of published versions, newest first. */
export async function listLegalVersionsAction(
  kind: LegalDocumentKind,
  page: number,
): Promise<ResultType<LegalVersionsPage>> {
  const admin = await requireLegalAdmin(kind, FAILED);
  if (Result.isError(admin)) return admin;

  return toResult(await admin.value.legal.listVersions(kind, { page }), {
    fallbackMessage: FAILED,
    logMessage: "Listing legal document versions failed.",
    loggerName: "legal.versions",
  });
}
