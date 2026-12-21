"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Result, type ResultType } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { workspaceDestination } from "@/lib/routes/workspace-destination";
import { isTermsVersionNumber } from "../shared/terms-result";
import { refreshWhenStale } from "../shared/refresh-when-stale.server";
import { requireLegalApi } from "../shared/require-legal-api.server";

const RETRY = "Could not record the acceptance. Try again.";
const ADMIN_ONLY = "Only an organization admin can accept the Terms.";
const LOG = {
  fallbackMessage: RETRY,
  logMessage: "Terms acceptance failed.",
  loggerName: "legal.acceptance",
};

/**
 * Accepts the shown Terms version for the caller's organization, then returns
 * to the validated workspace page. A version that is no longer current is a
 * `terms_stale` error: the page re-reads the current one.
 */
export async function acceptTerms(input: {
  number: number;
  returnUrl?: string;
}): Promise<ResultType<void>> {
  if (!isTermsVersionNumber(input.number)) return Result.error(RETRY);
  const api = await requireLegalApi();
  if (Result.isError(api)) return api;
  const userAgent = (await headers()).get("user-agent") ?? undefined;
  const accepted = await api.value.legal.accept(input.number, userAgent);
  const result = toResult(accepted, LOG);
  if (Result.isError(result))
    return refreshWhenStale(
      result,
      result.statusCode === 403 ? ADMIN_ONLY : RETRY,
    );
  revalidatePath("/", "layout");
  redirect(workspaceDestination(input.returnUrl));
}
