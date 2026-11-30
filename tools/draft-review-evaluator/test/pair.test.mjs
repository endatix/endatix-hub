import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { createHash, randomUUID, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { request } from "node:https";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { generate } from "selfsigned";

const sha = input => createHash("sha256").update(input).digest("hex");
const endpoint = "/api/internal/draft-reviews/evaluate";
const form = { elements: [{ type: "text", name: "first", title: "First" }, { type: "text", name: "second" }] };
function input(ops, baseJson = JSON.stringify(form)) {
  const operationsJson = typeof ops === "string" ? ops : JSON.stringify(ops);
  return { requestId: randomUUID(), tenantId: "11", formId: "9007199254740993", baseVersion: "2",
    baseJson, operationsJson, baseDigest: sha(baseJson), operationsDigest: sha(operationsJson) };
}

async function certificates(dir) {
  const commonName = value => [{ name: "commonName", value }];
  const options = { algorithm: "sha256", notAfterDate: new Date(Date.now() + 86_400_000) };
  const issuer = await generate(commonName("synthetic-ca"), {
    ...options, extensions: [{ name: "basicConstraints", cA: true, critical: true }],
  });
  writeFileSync(join(dir, "ca.pem"), issuer.cert);
  for (const name of ["server", "client", "other"]) {
    const leaf = await generate(commonName(name), {
      ...options, ca: { key: issuer.private, cert: issuer.cert },
      extensions: [
        { name: "basicConstraints", cA: false },
        { name: "extKeyUsage", serverAuth: name === "server", clientAuth: name !== "server" },
        { name: "subjectAltName", altNames: [{ type: 7, ip: "127.0.0.1" }] },
      ],
    });
    writeFileSync(join(dir, `${name}.pem`), leaf.cert);
    writeFileSync(join(dir, `${name}.key`), leaf.private, { mode: 0o600 });
  }
}

function send(dir, port, body, peer = "client", headers = {}) {
  return new Promise((done, fail) => {
    const read = file => readFileSync(join(dir, file));
    const client = request({ host: "127.0.0.1", port, path: endpoint, method: "POST", ca: read("ca.pem"),
      ...(peer && { key: read(`${peer}.key`), cert: read(`${peer}.pem`) }),
      headers: { "content-type": "application/json", ...headers }, agent: false, timeout: 15000 }, res => {
      let text = "";
      res.setEncoding("utf8").on("data", part => { text += part; });
      res.on("end", () => done({ status: res.statusCode, data: text && JSON.parse(text) }));
    });
    client.on("error", fail);
    client.on("timeout", () => client.destroy(new Error("Timed out.")));
    client.end(JSON.stringify(body));
  });
}

test("paired artifact evaluates exact inputs over mutual TLS without a user credential", { timeout: 60000 }, async t => {
  const file = resolve(process.env.DRAFT_EVALUATOR_ARTIFACT);
  const digest = sha(readFileSync(file));
  const dir = mkdtempSync(join(tmpdir(), "review-pair-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await certificates(dir);
  const cert = new X509Certificate(readFileSync(join(dir, "client.pem")));
  const proc = spawn(process.execPath, [file], { env: {
    DRAFT_EVALUATOR_DIGEST: digest, DRAFT_EVALUATOR_PORT: "0", DRAFT_EVALUATOR_CLIENT_SHA256: sha(cert.raw),
    DRAFT_EVALUATOR_CERT_FILE: join(dir, "server.pem"), DRAFT_EVALUATOR_KEY_FILE: join(dir, "server.key"),
    DRAFT_EVALUATOR_CLIENT_CA_FILE: join(dir, "ca.pem"),
  }, stdio: ["ignore", "pipe", "pipe"] });
  const stopped = once(proc, "exit");
  t.after(async () => { proc.kill(); await stopped; });
  const lines = createInterface({ input: proc.stdout });
  const [ready] = await Promise.race([once(lines, "line"), stopped.then(() => { throw new Error("Evaluator did not start."); })]);
  const { port, evaluatorDigest } = JSON.parse(ready);
  assert.equal(evaluatorDigest, digest);
  const patch = input([{ op: "move", from: "/elements/1", path: "/elements/0" },
    { op: "test", path: "/elements/1/title", value: "First" }, { op: "replace", path: "/elements/1/title", value: "Changed" }]);
  const { status, data } = await send(dir, port, patch);
  assert.equal(status, 200);
  const { requestId, tenantId, formId, baseVersion, baseDigest, operationsDigest, operationsJson } = patch;
  const identity = { requestId, tenantId, formId, baseVersion, baseDigest, operationsDigest };
  assert.deepEqual(data, { ...identity, candidateJson: JSON.stringify({ elements: [
    { type: "text", name: "second" }, { type: "text", name: "first", title: "Changed" }] }),
    findings: [], introduced: [], reviewWarnings: [], evaluatorDigest: digest, surveyCoreVersion: "3.2.5" });
  const invalid = [
    { ...patch, operationsDigest: patch.baseDigest }, { ...patch, candidateJson: "{}" },
    input('[{"op":"test","op":"remove","path":"/elements"}]'),
    input([{ op: "remove", path: "/missing" }]), input(operationsJson, '{"large":9007199254740993}'),
    input(operationsJson, '{"decimal":0.10000000000000001}'), input(operationsJson, '{"text":"\\ud800"}'),
  ];
  for (const value of invalid) assert.equal((await send(dir, port, value)).status, 400);
  const broken = { elements: [{ type: "expression", name: "calc", expression: "2+2", readOnly: true }] };
  const previous = await send(dir, port, input([{ op: "add", path: "/title", value: "Survey" }], JSON.stringify(broken)));
  assert.ok(previous.data.findings.some(f => f.ruleId === "expression/read-only"));
  assert.deepEqual(previous.data.introduced, []);
  const introduced = await send(dir, port, input([{ op: "add", path: "/elements/-", value: broken.elements[0] }]));
  assert.ok(introduced.data.introduced.some(f => f.ruleId === "expression/read-only"));
  const pages = { pages: [{ name: "start", elements: form.elements }] };
  const warnings = await send(dir, port, input([{ op: "add", path: "/pages/-", value: { name: "extra", elements: [] } }], JSON.stringify(pages)));
  assert.ok(warnings.data.reviewWarnings.some(f => f.ruleId === "page/empty"));
  assert.equal((await send(dir, port, patch, "other")).status, 403);
  assert.equal((await send(dir, port, patch, "client", { authorization: "Bearer synthetic" })).status, 400);
  await assert.rejects(send(dir, port, patch, null));
});
