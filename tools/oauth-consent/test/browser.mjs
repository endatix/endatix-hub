// Opt-in integrated fixture. Starts one loopback Next dev server and an HTTPS
// gateway. Hub and synthetic issuer have the *same* browser origin.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, generateKeyPairSync, randomBytes, X509Certificate } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { chromium, expect } from "@playwright/test";
import { generate } from "selfsigned";
import { issuerFixture } from "./issuer-fixture.mjs";

assert.ok(process.argv.includes("--run-fixture"), "Run explicitly after exclusive allocation");
const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), "oauth-ui-fixture-"));
const observations = [], navigations = [], webSockets = new Set();
let gateway, dev, browser, fixture, devPort, logs = "", stage = "setup";
async function ready() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (dev.exitCode !== null) throw new Error("Next exited");
    const port = /Local:\s+http:\/\/[^:\s]+:(\d+)/.exec(stripVTControlCharacters(logs))?.[1];
    if (port && /Ready in/.test(logs)) return Number(port);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Next startup timed out");
}
function startHub(origin, cert, signer) {
  const env = Object.fromEntries(["PATH", "HOME", "TMPDIR", "LANG"].filter(k => process.env[k]).map(k => [k, process.env[k]]));
  writeFileSync(join(dir, "ca.pem"), cert);
  writeFileSync(join(dir, "oauth.key"), signer.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  writeFileSync(join(dir, "font.cjs"), `module.exports = {"https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&display=swap":"/* latin */\\n@font-face { font-family:'Instrument Sans';font-weight:400 700;src:local('Arial'); }"}`);
  const secret = randomBytes(48).toString("base64url");
  Object.assign(env, { AUTH_URL: origin, AUTH_TRUST_HOST: "true", AUTH_SECRET: secret, SESSION_SECRET: secret,
    ENDATIX_BASE_URL: origin, ENDATIX_API_PREFIX: "/fixture-api", OAUTH_CONSENT_AUDIENCE: "urn:fixture:oauth",
    OAUTH_CONSENT_SIGNING_KEY_FILE: join(dir, "oauth.key"), OAUTH_CONSENT_SIGNING_KEY_ID: "fixture",
    OTEL_SDK_DISABLED: "true", NEXT_TELEMETRY_DISABLED: "1", NODE_EXTRA_CA_CERTS: join(dir, "ca.pem"),
    NEXT_FONT_GOOGLE_MOCKED_RESPONSES: join(dir, "font.cjs"), NODE_OPTIONS: `--import="${new URL("./observe-resume.mjs", import.meta.url).href}"`,
    HTTP_PROXY: "http://127.0.0.1:1", HTTPS_PROXY: "http://127.0.0.1:1", NO_PROXY: "localhost,127.0.0.1" });
  const proc = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", "0"],
    { cwd: root, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [proc.stdout, proc.stderr]) stream.on("data", chunk => { logs += chunk.toString(); });
  return proc;
}
function proxyHub(req, res, fixture, origin) {
  const path = new URL(req.url, origin).pathname;
  if (req.method === "POST" && (path === "/device" || path.startsWith("/oauth/consent/"))) {
    fixture.actions.push({ page: path === "/device" ? "lookup" : "consent",
      sameOrigin: req.headers.origin === origin, originOnlyReferrer: req.headers.referer === `${origin}/` });
  }
  // Preserve the browser's headers, including Origin, Referer and Host.
  const upstream = request({ hostname: "127.0.0.1", port: devPort, path: req.url, method: req.method,
    headers: { ...req.headers, "x-forwarded-proto": "https" } }, reply => {
    res.writeHead(reply.statusCode, reply.headers); reply.pipe(res);
  });
  upstream.on("error", () => { res.writeHead(502); res.end(); });
  req.pipe(upstream);
}

function proxyDevSocket(req, socket, head) {
  if (!devPort || new URL(req.url, "http://localhost").pathname !== "/_next/hmr") return socket.destroy();
  const upgrade = request({ hostname: "127.0.0.1", port: devPort, path: req.url, headers: req.headers });
  upgrade.on("upgrade", (reply, upstream, buffered) => {
    webSockets.add(socket); webSockets.add(upstream);
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(reply.headers).map(([k,v]) => `${k}: ${v}`).join("\r\n")}\r\n\r\n`);
    if (head.length) upstream.write(head);
    if (buffered.length) socket.write(buffered);
    socket.pipe(upstream); upstream.pipe(socket);
    socket.on("close", () => { upstream.destroy(); webSockets.delete(socket); });
    upstream.on("close", () => { socket.destroy(); webSockets.delete(upstream); });
    socket.on("error", () => upstream.destroy());
    upstream.on("error", () => socket.destroy());
  });
  upgrade.on("error", () => socket.destroy());
  upgrade.end();
}
async function exercise(page, origin, fixture, name) {
  const c = fixture.cases[name];
  stage = `${name}: open`;
  await page.goto(`${origin}/start/${name}`);
  if (name === "allow") {
    await page.getByLabel("Email", { exact: true }).fill(fixture.email);
    await page.getByLabel("Password", { exact: true }).fill(fixture.password);
    await page.getByRole("button", { name: /sign in with email/i }).click();
  }
  if (name === "device") {
    await page.getByLabel("Code shown on your device").fill(fixture.code.toLowerCase());
    await page.getByRole("button", { name: "Review sign-in request" }).click();
    await page.getByLabel("Enter the matching code to allow access").fill(fixture.code);
  }
  stage = `${name}: render consent`;
  await expect(page.getByRole("heading", { name: "Sign in to Fixture CLI?" })).toBeVisible({ timeout: 90_000 });
  const renewal = page.getByRole("checkbox");
  await expect(renewal).not.toBeChecked();
  if (name === "allow") { stage = "allow: select renewal"; await renewal.check(); }
  assert.equal(c.decisions.length, 0);
  stage = `${name}: click decision`;
  await page.getByRole("button", { name: name === "deny" ? "Deny" : "Allow", exact: true }).click();
  stage = `${name}: observe decision outcome`;
  if (name === "device" || name === "accepted") {
    const message = name === "device" ? "Device sign-in approved." : "The decision could not be verified.";
    await expect(page.getByRole("status").filter({ hasText: message })).toBeVisible();
    assert.equal(c.visits.length, 0);
  } else {
    await page.waitForURL(`${origin}/fixture-api/oauth/resume/${c.resume}`);
    assert.deepEqual(c.visits, [{ method: "GET", destination: "document", mode: "navigate", correlated: true, rsc: false }]);
  }
  assert.equal(c.decisions.length, 1);
  observations.push({ name, decisions: c.decisions, resumeVisits: c.visits });
}
async function run() {
  assert.ok(!existsSync(".next/dev/lock"), "worktree already in use");
  const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
  fixture = await issuerFixture(keys.publicKey);
  const tls = await generate([{ name: "commonName", value: "localhost" }], { algorithm: "sha256", extensions: [
    { name: "basicConstraints", cA: true }, { name: "subjectAltName", altNames: [{ type: 2, value: "localhost" }, { type: 7, ip: "127.0.0.1" }] },
  ] });
  let origin;
  gateway = createServer({ cert: tls.cert, key: tls.private }, (req, res) => {
    if (req.url.startsWith("/start/") || req.url.startsWith("/fixture-api/")) {
      fixture.handle(req, res, origin).catch(() => { fixture.errors.push("issuer assertion"); res.writeHead(500); res.end(); });
    } else proxyHub(req, res, fixture, origin);
  });
  gateway.on("upgrade", proxyDevSocket);
  await new Promise(resolve => gateway.listen(0, "127.0.0.1", resolve));
  origin = `https://localhost:${gateway.address().port}`;
  dev = startHub(origin, tls.cert, keys.privateKey);
  devPort = await ready();
  // Require our child to observe the probe on the OS-assigned port before
  // forwarding anything from Chromium. No fixture credentials on the probe.
  await (await fetch(`http://127.0.0.1:${devPort}/robots.txt`, { redirect: "manual" })).arrayBuffer();
  assert.ok(logs.includes(`FIXTURE_DEV_LISTENER ${devPort}\n`));
  observations.push({ gatewayPort: gateway.address().port, devPort, devProcessGroup: dev.pid, ownedListenerProbe: true });
  const spki = new X509Certificate(tls.cert).publicKey.export({ type: "spki", format: "der" });
  browser = await chromium.launch({ args: [
    `--ignore-certificate-errors-spki-list=${createHash("sha256").update(spki).digest("base64")}`,
    "--disable-background-networking", "--proxy-server=http://127.0.0.1:1", "--proxy-bypass-list=localhost",
    "--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND",
  ] });
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.route("**/*", r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  const page = await ctx.newPage();
  page.on("response", res => {
    const route = new URL(res.url()).pathname;
    if (res.request().isNavigationRequest() || res.request().method() === "POST") {
      navigations.push({ route: route.startsWith("/oauth/consent/") ? "consent" : route === "/device" ? "device"
        : route === "/signin" ? "signin" : route.startsWith("/fixture-api/oauth/resume/") ? "resume" : "other",
        method: res.request().method(), status: res.status() });
    }
  });
  page.setDefaultTimeout(90_000);
  for (const name of ["allow", "deny", "device", "accepted"]) await exercise(page, origin, fixture, name);
  stage = "origin and raw-log assertions";
  assert.equal(fixture.actions.length, 5);
  assert.ok(fixture.actions.every(action => action.sameOrigin && action.originOnlyReferrer));
  assert.deepEqual(fixture.lookupCodes, [true]); assert.deepEqual(fixture.errors, []);
  const terminal = stripVTControlCharacters(logs);
  assert.ok(!terminal.includes("UNEXPECTED_SERVER_RESUME"));
  assert.ok(!fixture.privateStrings.some(value => terminal.includes(value)));
  assert.ok(!/\/signin\?returnUrl=|%2foauth%2fconsent%2f/i.test(terminal));
  observations.push({ actions: fixture.actions, rawDevOutputContainsSensitiveValues: false, ownedLoopback: true });
}
try {
  await run();
  console.log(JSON.stringify({ passed: true, observations }, null, 2));
} catch (error) {
  // Do not print Playwright call logs (locators and URLs can carry handles).
  const results = Object.entries(fixture?.cases ?? {}).map(([name, c]) => ({ name, decisions: c.decisions.length, visits: c.visits.length }));
  console.error(JSON.stringify({ passed: false, stage, errorType: error.name, observations, navigations,
    actions: fixture?.actions, issuerErrors: fixture?.errors.length, results,
    defaultOutputContainedSensitiveValue: fixture?.privateStrings.some(value => logs.includes(value)) }));
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (dev && dev.exitCode === null && dev.signalCode === null) {
    const done = once(dev, "exit");
    process.kill(-dev.pid, "SIGTERM");
    const kill = setTimeout(() => { try { process.kill(-dev.pid, "SIGKILL"); } catch {} }, 10_000);
    await done; clearTimeout(kill);
  }
  for (const socket of webSockets) socket.destroy();
  if (gateway) { gateway.closeAllConnections(); await new Promise(resolve => gateway.close(resolve)); }
  rmSync(dir, { recursive: true, force: true });
}
