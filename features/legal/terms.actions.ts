"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  EndatixApi,
  isAuthError,
  isConflictError,
  isForbiddenError,
  type ApiResult,
} from "@/lib/endatix-api";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { workspaceDestination } from "@/lib/routes/workspace-destination";

export type AcceptTermsResult =
  | { status: "stale" }
  | { status: "error"; message: string };

const RETRY = "Could not record the acceptance. Try again.";

/**
 * Accepts the shown Terms version for the caller's organization, then returns
 * to the validated workspace page. A version that is no longer current is
 * `stale`: the page re-reads the current one.
 */
export async function acceptTerms(input: {
  number: number;
  returnUrl?: string;
}): Promise<AcceptTermsResult> {
  if (!(await termsAcceptanceEnabled()) || !isVersionNumber(input.number))
    return { status: "error", message: RETRY };
  const accessToken = await signedInToken();
  const userAgent = (await headers()).get("user-agent") ?? undefined;
  const result = await new EndatixApi(accessToken).legal.accept(
    input.number,
    userAgent,
  );
  if (result.success) {
    revalidatePath("/", "layout");
    redirect(workspaceDestination(input.returnUrl));
  }
  return acceptanceFailure(result);
}

/** Records that a tenant Admin saw the banner for this version. */
export async function recordTermsBannerNotice(
  number: number,
): Promise<{ stale: boolean }> {
  if (!(await termsAcceptanceEnabled()) || !isVersionNumber(number))
    return { stale: false };
  const session = await auth();
  if (!session?.accessToken) return { stale: false };
  const result = await new EndatixApi(
    session.accessToken,
  ).legal.recordBannerNotice(number);
  return { stale: isConflictError(result) };
}

function acceptanceFailure(result: ApiResult<void>): AcceptTermsResult {
  if (isAuthError(result)) redirect("/signin");
  if (isConflictError(result)) {
    revalidatePath("/", "layout");
    return { status: "stale" };
  }
  toResult(result, {
    fallbackMessage: RETRY,
    logMessage: "Terms acceptance failed.",
    loggerName: "legal.acceptance",
  });
  if (isForbiddenError(result))
    return {
      status: "error",
      message: "Only an organization admin can accept the Terms.",
    };
  return { status: "error", message: RETRY };
}

async function signedInToken() {
  const session = await auth();
  if (!session?.accessToken || session.error) redirect("/signin");
  return session.accessToken;
}

function isVersionNumber(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}
