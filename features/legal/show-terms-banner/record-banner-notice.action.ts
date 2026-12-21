"use server";

import { Result, type ResultType } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { isTermsVersionNumber } from "../shared/terms-result";
import { refreshWhenStale } from "../shared/refresh-when-stale.server";
import { requireLegalApi } from "../shared/require-legal-api.server";

const FAILED = "Could not record the Terms banner notice.";

/** Records that a tenant Admin saw the banner for this Terms version. */
export async function recordTermsBannerNotice(
  number: number,
): Promise<ResultType<void>> {
  if (!isTermsVersionNumber(number)) return Result.error(FAILED);
  const api = await requireLegalApi();
  if (Result.isError(api)) return api;
  const result = toResult(await api.value.legal.recordBannerNotice(number), {
    fallbackMessage: FAILED,
    logMessage: "Recording the Terms banner notice failed.",
    loggerName: "legal.notice",
  });
  return Result.isError(result) ? refreshWhenStale(result, FAILED) : result;
}
