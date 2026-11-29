import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { importPKCS8, SignJWT } from "jose";
import type { ConfirmTarget } from "./consent.server";

export async function consentTrust() {
  const file = process.env.DRAFT_REVIEW_SIGNING_KEY_FILE;
  const kid = process.env.DRAFT_REVIEW_SIGNING_KEY_ID;
  const audience = process.env.DRAFT_REVIEW_AUDIENCE;
  if (!file || !kid || !audience) return null;
  try {
    const key = await importPKCS8(await readFile(file, "utf8"), "ES256");
    return { key, kid, audience };
  } catch { return null; }
}

export async function signConfirmation(target: ConfirmTarget, bearer: string, trust: NonNullable<Awaited<ReturnType<typeof consentTrust>>>) {
  const { formId, reviewId, baseVersion, binding, expiresAt, openedBy } = target;
  const now = Math.floor(Date.now() / 1000);
  const expiry = Math.min(now + 60, Math.floor(Date.parse(expiresAt) / 1000));
  if (!Number.isFinite(expiry) || expiry <= now) throw new Error("Expired review.");
  return new SignJWT({ ...openedBy, formId, reviewId, baseVersion, binding,
    ath: createHash("sha256").update(bearer, "utf8").digest("base64url") })
    .setProtectedHeader({ alg: "ES256", kid: trust.kid, typ: "endatix-draft-review+jwt" })
    .setIssuer("endatix-hub-draft-review").setAudience(trust.audience)
    .setIssuedAt(now).setExpirationTime(expiry).setJti(randomUUID()).sign(trust.key);
}
