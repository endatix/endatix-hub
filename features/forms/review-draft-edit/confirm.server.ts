import "server-only";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { Result } from "@/lib/result";
import { browserOrigin, reviewer, type ConfirmTarget } from "./consent.server";
import { consentTrust, signConfirmation } from "./review-assertion.server";
import { readDraftReview, reviewApiUrl } from "./read-review.server";
import { reviewForRoute } from "./review";

function refused(status: number) {
  if (status === 403) return Result.error<string>("Confirmation is not permitted for this login or tenant.");
  if ([409, 410, 412].includes(status)) return Result.error<string>("The review has expired or changed. Request a fresh review.");
  return Result.error<string>("Confirmation could not be verified. Reopen the review to check its recorded outcome.");
}

async function postConfirmation(target: ConfirmTarget, bearer: string, assertion: string) {
  const response = await fetch(`${reviewApiUrl(target)}/confirm`, {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${bearer}`,
      "Content-Type": "application/json",
      "If-Match": `"${target.baseVersion}"`,
      "endatix-review-assertion": assertion,
    },
    body: JSON.stringify({ binding: target.binding }),
  });
  return acknowledgement(response, target);
}

function inspectionFailure(httpStatus: number | null) {
  if (httpStatus === 403) {
    return Result.error<string>("Confirmation is not permitted for this login or tenant. No confirmation was sent. Reopen the review after access is restored.");
  }
  return Result.error<string>("The review could not be checked. No confirmation was sent. Reopen the review to try again.");
}

async function acknowledgement(response: Response, target: ConfirmTarget) {
  if (!response.ok) return refused(response.status);
  const ack = reviewForRoute(await response.json(), target);
  if (!ack || !("version" in ack) || ack.baseVersion !== target.baseVersion) return refused(503);
  if (response.headers.get("etag") !== `"${ack.version}"`) return refused(503);
  return Result.success(`Draft ${ack.status} at Version ${ack.version}.`);
}

async function confirmingBearer({ openedBy }: ConfirmTarget) {
  const request = await headers();
  const origin = browserOrigin();
  if (!origin || request.get("origin") !== origin.origin) return null;
  const session = await auth();
  const current = await reviewer(session, request);
  if (!current || current.sub !== openedBy.sub || current.tenantId !== openedBy.tenantId ||
      current.loginIssuer !== openedBy.loginIssuer || current.loginSid !== openedBy.loginSid) return null;
  return session?.accessToken;
}

export async function confirmDisplayedReview(target: ConfirmTarget) {
  try {
    const bearer = await confirmingBearer(target);
    if (!bearer) return refused(403);
    const trust = await consentTrust();
    if (!trust) return refused(503);
    const { review, httpStatus } = await readDraftReview(target, bearer);
    if (!review) return inspectionFailure(httpStatus);
    if (review.baseVersion !== target.baseVersion) return refused(409);
    if ("version" in review) return Result.success(`Draft ${review.status} at Version ${review.version}.`);
    if (review.status !== "pending" || review.binding !== target.binding || review.expiresAt !== target.expiresAt) return refused(409);
    return await postConfirmation(target, bearer, await signConfirmation(target, bearer, trust));
  } catch { return refused(503); }
}
