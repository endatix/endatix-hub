// Local companion for the browser test only. Not an OAuth authorization server.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

const opaque = () => randomBytes(32).toString("base64url");
const json = (res, data, status = 200) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
};
async function body(req) {
  const parts = [];
  for await (const chunk of req) parts.push(chunk);
  return JSON.parse(Buffer.concat(parts).toString());
}

export async function issuerFixture(publicKey) {
  const sid = randomUUID(), password = opaque(), email = "fixture@example.test";
  const native = await new SignJWT({ sid, tid: "8" }).setSubject("7").setIssuer("synthetic-native")
    .setExpirationTime("1h").setProtectedHeader({ alg: "HS256" }).sign(randomBytes(32));
  const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
  const cases = Object.fromEntries(["allow", "deny", "device", "accepted"].map(name => [name, {
    id: opaque(), binding: opaque(), resume: opaque(), correlation: opaque(), decisions: [], visits: [],
  }]));
  const code = "ABCD-2345";
  const actions = [];
  const lookupCodes = [];
  const errors = [];
  const privateStrings = [native, password, code, code.replace("-", ""), ...Object.values(cases).flatMap(c => [c.id, c.resume, c.binding])];
  async function handle(req, res, origin) {
    const path = new URL(req.url, origin).pathname;
    if (path.startsWith("/start/")) {
      const name = path.slice("/start/".length);
      const c = cases[name];
      res.writeHead(302, { location: name === "device" ? "/device" : `/oauth/consent/${c.id}`,
        "set-cookie": `correlation=${c.correlation}; Path=/fixture-api/oauth/resume; Secure; HttpOnly; SameSite=Lax` });
      return res.end();
    }
    if (path === "/fixture-api/auth/login") {
      const credentials = await body(req);
      assert.ok(credentials.email === email && credentials.password === password);
      return json(res, { email, accessToken: native, refreshToken: opaque() });
    }
    if (path.startsWith("/fixture-api/oauth/resume/")) {
      const c = Object.values(cases).find(c => path.endsWith(`/${c.resume}`));
      assert.ok(c);
      c.visits.push({ method: req.method, destination: req.headers["sec-fetch-dest"], mode: req.headers["sec-fetch-mode"],
        correlated: req.headers.cookie?.split("; ").includes(`correlation=${c.correlation}`) === true,
        rsc: req.headers.rsc !== undefined });
      return json(res, { complete: true });
    }
    assert.ok(req.headers.authorization === `Bearer ${native}` && !req.headers.cookie);
    if (path === "/fixture-api/auth/me") return json(res, { userId: "7", localUserId: "7", tenantId: "8", expiresAt });
    if (path === "/fixture-api/oauth/device/inspect") {
      assert.equal(req.method, "POST");
      lookupCodes.push((await body(req)).userCode === code.replace("-", ""));
      return json(res, { interactionId: cases.device.id });
    }
    for (const [name, c] of Object.entries(cases)) {
      const target = `/fixture-api/oauth/interactions/${c.id}`;
      const flow = name === "device" ? "device" : "browser";
      if (path === target && req.method === "GET") return json(res, {
        interactionId: c.id, binding: c.binding, clientId: "endatix-cli", clientName: "Fixture CLI", flow,
        requestedScopes: ["offline_access"], resource: `${origin}/fixture-api`, expiresAt,
        ...(flow === "device" && { userCode: code }),
      });
      if (path !== `${target}/decision` || req.method !== "POST") continue;
      const decision = name === "deny" ? "deny" : "allow";
      const scopes = name === "allow" ? ["offline_access"] : [];
      const { payload } = await jwtVerify(req.headers["endatix-oauth-consent"], publicKey, {
        issuer: "endatix-hub-oauth-consent", audience: "urn:fixture:oauth", typ: "endatix-oauth-consent+jwt", algorithms: ["ES256"],
      });
      assert.ok(payload.interactionId === c.id && payload.binding === c.binding && payload.decision === decision);
      assert.ok(payload.sub === "7" && payload.tenantId === "8" && payload.loginSid === sid &&
        payload.loginIssuer === "synthetic-native" && payload.ath === createHash("sha256").update(native).digest("base64url"));
      assert.deepEqual(payload.approvedScopes, scopes);
      assert.deepEqual(await body(req), { decision, binding: c.binding, approvedScopes: scopes });
      c.decisions.push(decision);
      return json(res, { interactionId: c.id, binding: c.binding, decision, flow,
        ...(flow === "browser" && { resumeHandle: c.resume }) }, name === "accepted" ? 202 : 200);
    }
    json(res, {}, 404);
  }
  return { email, password, code, cases, actions, lookupCodes, errors, privateStrings, handle };
}
