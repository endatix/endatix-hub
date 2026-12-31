"use server";

import type {
  LegalDocumentKind,
  LegalVersionText,
} from "@/lib/endatix-api/legal/types";
import { Result, type ResultType } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { requireLegalAdmin } from "./require-legal-admin.server";

const FAILED = "Could not load that version.";

/** One published version with its text. */
export async function readLegalVersionAction(
  kind: LegalDocumentKind,
  number: number,
): Promise<ResultType<LegalVersionText>> {
  const admin = await requireLegalAdmin(kind, FAILED);
  if (Result.isError(admin)) return admin;
  if (!Number.isInteger(number) || number < 1) return Result.error(FAILED);

  return toResult(await admin.value.legal.getVersion(kind, number), {
    fallbackMessage: FAILED,
    logMessage: "Loading a legal document version failed.",
    loggerName: "legal.version",
  });
}
