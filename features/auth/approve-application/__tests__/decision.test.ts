import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encode } from "next-auth/jwt";
import { jwtVerify, UnsecuredJWT } from "jose";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { decide, inspect, lookupDevice } from "../interaction.server";
import { Result } from "@/lib/result";
import { readChoice } from "../interaction";
import granular from "./fixtures/product-consent.json";
import * as pairing from "../pairing.server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), headers: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
const { interactionId: id, binding } = granular.browser;
const api = "https://issuer.example.test/api";
const origin = "https://hub.example.test";
const secret = "synthetic-test-session";
const login = { iss: "native", sub: "7", sid: "session-1" };
const bearer = new UnsecuredJWT({ ...login, tid: "8" }).encode();
const person = { sub: "7", tenantId: "8", loginIssuer: "native", loginSid: "session-1" };
const view = { interactionId: id, binding, flow: "browser" as const, clientId: "endatix-cli" as const,
  clientName: "Synthetic CLI", resource: api, requestedScopes: ["offline_access" as const],
  expiresAt: "2099-01-01T00:00:00Z" };
const key = generateKeyPairSync("ec", { namedCurve: "P-256" });
const dir = mkdtempSync(join(tmpdir(), "oauth-fixture-"));
const file = join(dir, "sign.key");
writeFileSync(file, key.privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
afterAll(() => rmSync(dir, { recursive: true, force: true }));
async function requestHeaders(lineage = login) {
  const salt = "__Secure-authjs.session-token";
  const cookie = await encode({ salt, secret, token: { provider: "endatix", nativeLogin: lineage, access_token: bearer } });
  return new Headers({ origin, cookie: `${salt}=${cookie}` });
}
beforeEach(async () => {
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("AUTH_SECRET", secret);
  vi.stubEnv("ENDATIX_BASE_URL", "https://issuer.example.test");
  vi.stubEnv("OAUTH_CONSENT_SIGNING_KEY_FILE", file);
  vi.stubEnv("OAUTH_CONSENT_SIGNING_KEY_ID", "oauth-key");
  vi.stubEnv("OAUTH_CONSENT_AUDIENCE", "urn:fixture:oauth");
  mocks.headers.mockResolvedValue(await requestHeaders());
  mocks.auth.mockResolvedValue({ provider: "endatix", user: { id: "7" }, accessToken: bearer });
});

function serve(display: unknown = view, decision = "allow", acknowledgement?: unknown) {
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    expect(init).toMatchObject({ cache: "no-store", redirect: "error", credentials: "omit" });
    expect(new Headers(init.headers).get("authorization")).toBe(`Bearer ${bearer}`);
    if (url === `${api}/auth/me`) return Response.json({ userId: "7", localUserId: "7", tenantId: "8", expiresAt: view.expiresAt });
    if (url === `${api}/oauth/device/inspect`) return Response.json({ interactionId: id });
    if (url.endsWith("/decision")) return Response.json(acknowledgement ?? { interactionId: id, binding, flow: "browser", decision, resumeHandle: "r".repeat(43) });
    expect(url).toBe(`${api}/oauth/interactions/${id}`);
    return Response.json(display);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

it("inspects without deciding and keeps the bearer out of the display", async () => {
  const fetch = serve();
  const display = await inspect(id);
  expect(display).toEqual({ view, person });
  expect(fetch.mock.calls.map(([, init]) => init.method)).toEqual(["GET", "GET"]);
});

describe.each(["browser", "device"])("%s product consent", flow => {
  it.each(granular.decisions)("signs $decision with exactly $approvedScopes", async choice => {
    // Arrange
    const requested = flow === "browser" ? granular.browser : { ...granular.browser, ...granular.deviceFields };
    const ack = { interactionId: id, binding, decision: choice.decision, flow, ...(flow === "browser" && { resumeHandle: "r".repeat(43) }) };
    const fetch = serve(requested, choice.decision, ack);
    const display = await inspect(id);
    expect(display).not.toBeNull();
    const form = new FormData();
    form.set("decision", choice.decision);
    if (choice.renewal) form.set("renewal", "yes");
    if (flow === "device") form.set("code", "ABCD2345");
    for (const scope of choice.checkedProducts) form.append("productScope", scope);

    // Act
    const result = await decide(display!, readChoice(form)!);

    // Assert
    expect(Result.isSuccess(result)).toBe(true);
    const [, init] = fetch.mock.calls.at(-1)!;
    expect(JSON.parse(String(init.body))).toEqual({ binding, decision: choice.decision, approvedScopes: choice.approvedScopes });
    const proof = new Headers(init.headers).get("Endatix-OAuth-Consent")!;
    const { payload } = await jwtVerify(proof, key.publicKey, { audience: "urn:fixture:oauth", issuer: "endatix-hub-oauth-consent" });
    expect(payload.approvedScopes).toEqual(choice.approvedScopes);
  });
});

it.each([["forms:write"], ["forms:read", "forms:read"], ["WEBHOOKS:TEST"], ["offline_access", "offline_access"]])(
  "does not display unknown or duplicate requested scopes (%s)", async (...requestedScopes) => {
    // Arrange
    const fetch = serve({ ...view, requestedScopes });

    // Act & Assert
    expect(await inspect(id)).toBeNull();
    expect(fetch.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
  });

it.each([["forms:read", "forms:read"], ["webhooks:manage"]])(
  "does not send a decision for duplicate or unrequested product selections (%s)", async (...products) => {
    // Arrange
    const fetch = serve(granular.browser);
    const form = new FormData();
    form.set("decision", "allow");
    for (const scope of products) form.append("productScope", scope);
    const display = await inspect(id);

    // Act
    const result = await decide(display!, readChoice(form)!);

    // Assert
    expect(Result.isError(result)).toBe(true);
    expect(fetch.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
  });

it("refuses to sign after the issuer changes the displayed request order", async () => {
  // Arrange
  serve(granular.browser);
  const display = await inspect(id);
  const fetch = serve({ ...granular.browser, requestedScopes: [...granular.browser.requestedScopes].reverse() });

  // Act
  const result = await decide(display!, { decision: "allow", renewal: false, products: ["webhooks:test"] });

  // Assert
  expect(Result.isError(result)).toBe(true);
  expect(fetch.mock.calls.some(([url]) => url.endsWith("/decision"))).toBe(false);
});

it("accepts an unchanged identity-only interaction and form with no scope fields", async () => {
  // Arrange
  const fetch = serve({ ...view, requestedScopes: [] });
  const display = await inspect(id);
  const form = new FormData();
  form.set("decision", "allow");
  form.set("$ACTION_REF_fixture", "");

  // Act
  const result = await decide(display!, readChoice(form)!);

  // Assert
  expect(Result.isSuccess(result)).toBe(true);
  expect(JSON.parse(String(fetch.mock.calls.at(-1)![1].body))).toEqual({ decision: "allow", binding, approvedScopes: [] });
});

it.each([["allow", false, []], ["allow", true, ["offline_access"]], ["deny", true, []]] as const)(
  "binds %s and renewal %s to exactly the displayed grant", async (decision, renewal, scopes) => {
    const fetch = serve(view, decision);
    const result = await decide({ view, person }, { decision, renewal });
    expect(result).toEqual(Result.success({ resume: `${api}/oauth/resume/${"r".repeat(43)}` }));
    const [, init] = fetch.mock.calls.at(-1)!;
    expect(JSON.parse(String(init.body))).toEqual({ decision, binding, approvedScopes: scopes });
    const proof = new Headers(init.headers).get("Endatix-OAuth-Consent")!;
    const verified = await jwtVerify(proof, key.publicKey, { issuer: "endatix-hub-oauth-consent", audience: "urn:fixture:oauth", algorithms: ["ES256"] });
    expect(verified.protectedHeader).toEqual({ typ: "endatix-oauth-consent+jwt", alg: "ES256", kid: "oauth-key" });
    expect(verified.payload).toMatchObject({ ...person, interactionId: id, binding, decision, approvedScopes: scopes,
      ath: createHash("sha256").update(bearer).digest("base64url") });
    expect(verified.payload.exp! - verified.payload.iat!).toBeLessThanOrEqual(60);
    await expect(jwtVerify(proof, key.publicKey, { issuer: "endatix-hub-draft-review", typ: "endatix-draft-review+jwt" })).rejects.toThrow();
  });

it("never signs OAuth decisions with a configured Forms key when OAuth pairing is absent", async () => {
  // Arrange
  vi.stubEnv("DRAFT_REVIEW_SIGNING_KEY_FILE", file);
  vi.stubEnv("OAUTH_CONSENT_SIGNING_KEY_FILE", "");
  const fetch = serve();

  // Act
  const result = await decide({ view, person }, { decision: "allow", renewal: false });

  // Assert
  expect(Result.isError(result)).toBe(true);
  expect(fetch.mock.calls.some(([url]) => url.endsWith("/decision"))).toBe(false);
});

it("renders what the issuer returned and does not expose the bearer or assertion on inspection", async () => {
  // Arrange
  const fetch = serve();
  const { ReviewApplication } = await import("../review-application");
  const { renderToStaticMarkup } = await import("react-dom/server");

  // Act
  const html = renderToStaticMarkup(await ReviewApplication({ id }));

  // Assert
  for (const value of ["Synthetic CLI", "endatix-cli", api, "offline_access", "Allow", "Deny"]) expect(html).toContain(value);
  for (const value of [bearer, binding, "PRIVATE KEY"]) expect(html).not.toContain(value);
  expect(fetch.mock.calls.map(([, init]) => init.method)).toEqual(["GET", "GET"]);
});

it("redirects a signed-out person to native sign-in with a local return path before inspection", async () => {
  // Arrange
  const fetch = serve();
  mocks.auth.mockResolvedValue(null);
  const { ReviewApplication } = await import("../review-application");

  // Act & Assert
  await expect(ReviewApplication({ id })).rejects.toMatchObject({
    digest: expect.stringContaining(`/signin?returnUrl=${encodeURIComponent(`/oauth/consent/${id}`)}`),
  });
  expect(fetch).not.toHaveBeenCalled();
});

it.each(["origin", "lineage", "tenant", "scope", "binding", "expiry", "pairing", "bearer-header"])(
  "does not send a decision with invalid %s", async reason => {
    const fetch = serve({ ...view, binding: reason === "binding" ? "c".repeat(43) : binding,
      requestedScopes: reason === "scope" ? ["forms.edit"] : view.requestedScopes,
      expiresAt: reason === "expiry" ? "2000-01-01T00:00:00Z" : view.expiresAt });
    const headers = await requestHeaders(reason === "lineage" ? { ...login, sid: "other" } : login);
    if (reason === "origin") headers.delete("origin");
    if (reason === "bearer-header") headers.set("authorization", "Bearer test");
    if (reason === "pairing") vi.stubEnv("OAUTH_CONSENT_SIGNING_KEY_FILE", "");
    mocks.headers.mockResolvedValue(headers);
    const openedBy = reason === "tenant" ? { ...person, tenantId: "9" } : person;
    const result = await decide({ view, person: openedBy }, { decision: "allow", renewal: false });
    expect(Result.isError(result)).toBe(true);
    expect(fetch.mock.calls.some(([url]) => url.endsWith("/decision"))).toBe(false);
  });

it("looks up a device user code in the request body without deciding", async () => {
  const fetch = serve({ ...view, flow: "device", userCode: "ABCD-1234" });
  expect(await lookupDevice("abcd-1234")).toBe(id);
  const lookup = fetch.mock.calls.find(([url]) => url.endsWith("/device/inspect"));
  expect(JSON.parse(String(lookup?.[1].body))).toEqual({ userCode: "ABCD1234" });
  expect(fetch.mock.calls.some(([url]) => url.endsWith("/decision"))).toBe(false);
});

describe.each(["allow", "deny"])("browser %s", decision => {
  it.each(["", "ABCD-2345"])("rejects a posted device code (%s) before signing or posting", async code => {
    // Arrange
    const fetch = serve(view, decision);
    const display = await inspect(id);
    const sign = vi.spyOn(pairing, "signDecision");
    const form = new FormData();
    form.set("decision", decision);
    form.set("code", code);

    // Act
    const result = await decide(display!, readChoice(form)!);

    // Assert
    expect(Result.isError(result)).toBe(true);
    expect(sign).not.toHaveBeenCalled();
    expect(fetch.mock.calls.some(([url]) => url.endsWith("/decision"))).toBe(false);
  });
});

it.each([undefined, "", "WXYZ-9999"])("records device denial without a matching code (%s)", async code => {
  // Arrange
  const device = { ...view, flow: "device", userCode: "ABCD-2345" };
  const ack = { interactionId: id, binding, flow: "device", decision: "deny" };
  const fetch = serve(device, "deny", ack);
  const display = await inspect(id);
  const form = new FormData();
  form.set("decision", "deny");
  if (code !== undefined) form.set("code", code);

  // Act
  const result = await decide(display!, readChoice(form)!);

  // Assert
  expect(result).toEqual(Result.success({}));
  expect(JSON.parse(String(fetch.mock.calls.at(-1)![1].body))).toEqual({ binding, decision: "deny", approvedScopes: [] });
});

it("rejects non-ASCII device codes before case folding or lookup", async () => {
  // Arrange
  const fetch = serve();

  // Act & Assert
  expect(await lookupDevice("abcß123")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it.each(["ABCD1234", "WXYZ9999"])("compares the device code before approving: %s", async code => {
  // Arrange
  const device = { ...view, flow: "device" as const, userCode: "ABCD-1234" };
  const fetch = serve(device, "allow", { interactionId: id, binding, flow: "device", decision: "allow" });

  // Act
  const result = await decide({ view: device, person }, { decision: "allow", renewal: false, code });

  // Assert
  expect(Result.isSuccess(result)).toBe(code === "ABCD1234");
  expect(fetch.mock.calls.filter(([url]) => url.endsWith("/decision"))).toHaveLength(code === "ABCD1234" ? 1 : 0);
});

it("cannot request renewal when the original request only asked for identity", async () => {
  // Arrange
  const identityOnly = { ...view, requestedScopes: [] };
  const fetch = serve(identityOnly);

  // Act
  const result = await decide({ view: identityOnly, person }, { decision: "allow", renewal: true });

  // Assert
  expect(Result.isError(result)).toBe(true);
  expect(fetch.mock.calls.some(([url]) => url.endsWith("/decision"))).toBe(false);
});

it("does not follow an issuer response containing a callback URL", async () => {
  const fetch = serve(view, "allow", { interactionId: id, binding, flow: "browser", decision: "allow", resumeHandle: "https://outside.example/" });
  const result = await decide({ view, person }, { decision: "allow", renewal: false });
  expect(Result.isError(result)).toBe(true);
  expect(fetch.mock.calls.filter(([url]) => url.endsWith("/decision"))).toHaveLength(1);
});

it("does not confirm a matching receipt delivered with 202 Accepted", async () => {
  // Arrange
  const fetch = serve();
  const respond = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (url, init) => {
    const response = await respond(url, init);
    return url.endsWith("/decision") ? new Response(response.body, { status: 202 }) : response;
  });

  // Act
  const result = await decide({ view, person }, { decision: "allow", renewal: false });

  // Assert
  expect(Result.isError(result)).toBe(true);
  expect(fetch.mock.calls.map(([, init]) => init.method)).toEqual(["GET", "GET", "POST"]);
});

it("never repeats a decision after its acknowledgement is lost", async () => {
  // Arrange
  const fetch = serve();
  const respond = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (url, init) => {
    if (url.endsWith("/decision")) throw new TypeError("synthetic connection closed");
    return respond(url, init);
  });

  // Act
  const result = await decide({ view, person }, { decision: "deny", renewal: false });

  // Assert
  expect(result).toEqual(Result.error("The decision could not be verified. Check the application before starting again."));
  expect(fetch.mock.calls.map(([, init]) => init.method)).toEqual(["GET", "GET", "POST"]);
});

it("stops before signing when the account authorization expires after display", async () => {
  // Arrange
  const fetch = serve();
  const displayed = await inspect(id);
  expect(displayed).toEqual({ view, person });
  fetch.mockClear().mockResolvedValueOnce(Response.json({
    userId: "7", localUserId: "7", tenantId: "8", expiresAt: "2000-01-01T00:00:00Z",
  }));

  // Act
  const result = await decide(displayed!, { decision: "allow", renewal: true });

  // Assert
  expect(Result.isError(result)).toBe(true);
  expect(fetch.mock.calls.map(([url, init]) => [url, init.method])).toEqual([[`${api}/auth/me`, "GET"]]);
});

it("does not resume a browser from a device decision receipt", async () => {
  // Arrange
  const device = { ...view, flow: "device" as const, userCode: "ABCD-2345" };
  const fetch = serve(device, "deny", { interactionId: id, binding, flow: "device", decision: "deny", resumeHandle: "r".repeat(43) });

  // Act
  const result = await decide({ view: device, person }, { decision: "deny", renewal: true });

  // Assert
  expect(result).toEqual(Result.error("The decision could not be verified. Check the application before starting again."));
  expect(fetch.mock.calls.map(([, init]) => init.method)).toEqual(["GET", "GET", "POST"]);
});
