import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { SignJWT, importPKCS8 } from "jose";
import type { Choice, Display } from "./interaction";

export async function oauthPairing() {
  const file = process.env.OAUTH_CONSENT_SIGNING_KEY_FILE;
  const kid = process.env.OAUTH_CONSENT_SIGNING_KEY_ID;
  const audience = process.env.OAUTH_CONSENT_AUDIENCE;
  if (!file || !kid || !audience) return null;
  const key = await importPKCS8(await readFile(file, "utf8"), "ES256");
  return { key, kid, audience };
}

type DecisionProof = Display & { bearer: string; decision: Choice["decision"]; approvedScopes: string[] };
export async function signDecision(input: DecisionProof, pairing: NonNullable<Awaited<ReturnType<typeof oauthPairing>>>) {
  const { interactionId, binding, expiresAt } = input.view;
  const now = Math.floor(Date.now() / 1000);
  const expiry = Math.min(now + 60, Math.floor(Date.parse(expiresAt) / 1000));
  if (expiry <= now) throw new Error("Expired interaction.");
  return new SignJWT({ ...input.person, interactionId, binding, decision: input.decision,
    approvedScopes: input.approvedScopes, ath: createHash("sha256").update(input.bearer).digest("base64url") })
    .setProtectedHeader({ alg: "ES256", typ: "endatix-oauth-consent+jwt", kid: pairing.kid })
    .setIssuer("endatix-hub-oauth-consent").setAudience(pairing.audience)
    .setIssuedAt(now).setExpirationTime(expiry).setJti(randomUUID()).sign(pairing.key);
}
