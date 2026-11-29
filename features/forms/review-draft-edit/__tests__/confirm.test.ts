import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encode } from "next-auth/jwt";
import { jwtVerify, UnsecuredJWT } from "jose";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { confirmDisplayedReview } from "../confirm.server";

const mocks = vi.hoisted(() => ({ headers: vi.fn(), auth: vi.fn(), authorization: vi.fn() }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/features/auth/authorization", async original => ({
  ...(await original<typeof import("@/features/auth/authorization")>()), authorization: mocks.authorization,
}));
vi.mock("@/lib/endatix-api/endatix-api", () => ({ getEdatixApiUrl: () => "https://api.example.test/site/api" }));

const openedBy = { sub: "7", tenantId: "8", loginIssuer: "native-synthetic", loginSid: "3aa8db09-8e1c-45d9-9b99-bc0938adc3cc" };
const target = { formId: "42", reviewId: "64955fe9-77fd-40f1-85f4-83d843d7db01", baseVersion: "3",
  binding: "a".repeat(43), expiresAt: "2099-01-01T00:00:00Z", openedBy };
const pending = { ...target, status: "pending", formName: "Synthetic", operationsJson: '[{"op":"remove","path":"/title"}]', findings: [] };
const lineage = { iss: openedBy.loginIssuer, sub: openedBy.sub, sid: openedBy.loginSid };
const bearer = new UnsecuredJWT({ ...lineage, tid: "8" }).encode();
const secret = "synthetic-cookie-secret";
const cookieName = "__Secure-authjs.session-token";
const origin = "https://hub.example.test";
const dir = mkdtempSync(join(tmpdir(), "review-consent-"));
const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
const key = join(dir, "review.key");
writeFileSync(key, keys.privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function cookie(nativeLogin = lineage) {
  const value = await encode({ salt: cookieName, secret, token: {
    provider: "endatix", nativeLogin, access_token: bearer, id: "7",
  } });
  return `${cookieName}=${value}`;
}
beforeEach(async () => {
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("AUTH_SECRET", secret);
  vi.stubEnv("DRAFT_REVIEW_SIGNING_KEY_FILE", key);
  vi.stubEnv("DRAFT_REVIEW_SIGNING_KEY_ID", "test-key");
  vi.stubEnv("DRAFT_REVIEW_AUDIENCE", "urn:test:reviews");
  mocks.headers.mockResolvedValue(new Headers({ cookie: await cookie(), origin }));
  mocks.auth.mockResolvedValue({ provider: "endatix", user: { id: "7" }, accessToken: bearer });
  mocks.authorization.mockResolvedValue({
    requireAllPermissions: async () => {},
    checkAllPermissions: async () => ({ success: true }),
    getAuthorizationData: async () => ({ success: true, data: { tenantId: "8", userId: "7" } }),
  });
});

it("opening a configured review with an independent session shows a control but performs only the inspection GET", async () => {
  const { default: Page } = await import("@/app/(draft-review)/forms/[formId]/draft-reviews/[reviewId]/page");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json(pending));
  vi.stubGlobal("fetch", fetch);
  const page = await Page({ params: Promise.resolve({ formId: target.formId, reviewId: target.reviewId }) });
  const html = renderToStaticMarkup(page);
  expect(html).toContain("Confirm this draft edit");
  expect(html).not.toContain(bearer);
  expect(html).not.toContain("PRIVATE KEY");
  expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual(["GET"]);
});

it("refuses material different from the displayed binding, without submitting", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ ...pending, binding: "b".repeat(43) }));
  vi.stubGlobal("fetch", fetch);
  expect(Result.isError(await confirmDisplayedReview(target))).toBe(true);
  expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual(["GET"]);
});

it("reconciles a recorded unchanged outcome without another confirmation POST", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ ...target, status: "unchanged", version: "3", contentHash: "d".repeat(64) }));
  vi.stubGlobal("fetch", fetch);
  expect(await confirmDisplayedReview(target)).toEqual(Result.success("Draft unchanged at Version 3."));
  expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual(["GET"]);
});

it("confirms the stored binding using the current cookie lineage, not a policy or candidate supplied by the browser", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json(pending))
    .mockResolvedValueOnce(Response.json({ ...target, status: "saved", version: "4", contentHash: "b".repeat(64) }, { headers: { etag: '"4"' } }));
  vi.stubGlobal("fetch", fetch);
  const result = await confirmDisplayedReview(target);
  expect(result).toEqual(Result.success("Draft saved at Version 4."));
  const [url, init] = fetch.mock.calls[1];
  expect(String(url)).toBe(`https://api.example.test/site/api/forms/42/draft/reviews/${target.reviewId}/confirm`);
  expect(init).toMatchObject({ method: "POST", redirect: "error", cache: "no-store", credentials: "omit", body: JSON.stringify({ binding: target.binding }) });
  const headers = new Headers(init?.headers);
  expect(headers.get("If-Match")).toBe('"3"');
  expect(headers.get("Authorization")).toBe(`Bearer ${bearer}`);
  const verified = await jwtVerify(headers.get("Endatix-Review-Assertion")!, keys.publicKey, {
    algorithms: ["ES256"], issuer: "endatix-hub-draft-review", audience: "urn:test:reviews",
  });
  expect(verified.protectedHeader).toEqual({ alg: "ES256", typ: "endatix-draft-review+jwt", kid: "test-key" });
  expect(verified.payload).toMatchObject({ ...openedBy, reviewId: target.reviewId, formId: "42", baseVersion: "3", binding: target.binding,
    ath: createHash("sha256").update(bearer).digest("base64url") });
  expect(verified.payload.exp! - verified.payload.iat!).toBeLessThanOrEqual(60);
  expect(verified.payload).not.toHaveProperty("mode");
});

it.each(["absent-origin", "foreign-origin", "bearer-only", "replaced-session", "permission", "missing-key"])(
  "refuses %s before contacting the API", async reason => {
    const headers = new Headers({ cookie: await cookie(), origin });
    if (reason === "absent-origin") headers.delete("origin");
    if (reason === "foreign-origin") headers.set("origin", "https://other.example.test");
    if (reason === "bearer-only") { headers.delete("cookie"); headers.set("authorization", `Bearer ${bearer}`); }
    if (reason === "replaced-session") headers.set("cookie", await cookie({ ...lineage, sid: target.reviewId }));
    if (reason === "permission") mocks.authorization.mockResolvedValue({ checkAllPermissions: async () => ({ success: false }) });
    if (reason === "missing-key") vi.stubEnv("DRAFT_REVIEW_SIGNING_KEY_FILE", "");
    mocks.headers.mockResolvedValue(headers);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(Result.isError(await confirmDisplayedReview(target))).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });

it.each([403, 410, 412, 503])("keeps the API's %i refusal terminal with no ordinary PUT fallback", async status => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json(pending))
    .mockResolvedValueOnce(Response.json({ detail: "untrusted detail" }, { status }));
  vi.stubGlobal("fetch", fetch);
  const result = await confirmDisplayedReview(target);
  expect(Result.isError(result)).toBe(true);
  expect(JSON.stringify(result)).not.toContain("untrusted detail");
  expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual(["GET", "POST"]);
});
