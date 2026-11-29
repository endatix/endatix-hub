import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { evaluateReview, InvalidReview } from "./evaluate.mjs";

const limit = 4 * 1024 * 1024;
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

function evaluateIsolated(text, artifact) {
  return new Promise((resolve, reject) => {
    // Only the startup-verified program is executable. Request data is cloned
    // separately; replacing the file during a rolling update cannot mix builds.
    const worker = new Worker(artifact.program, {
      eval: true, workerData: { text, digest: artifact.digest }, env: {},
      resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
    });
    const timeout = setTimeout(() => void worker.terminate(), 10_000);
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", () => { clearTimeout(timeout); reject(new Error("Evaluator stopped.")); });
  });
}

async function readBody(request) {
  const chunks = [];
  let length = 0;
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    length += part.length;
    if (length > limit) return null;
    chunks.push(part);
  }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)); }
  catch { return null; }
}

function handler(clientPin, artifact) {
  let busy = false;
  return async (request, reply) => {
    reply.setHeader("cache-control", "no-store");
    const cert = request.socket.getPeerCertificate();
    if (!request.socket.authorized || !cert.raw || sha256(cert.raw) !== clientPin) return reply.writeHead(403).end();
    if (request.url !== "/api/internal/draft-reviews/evaluate" || request.method !== "POST") return reply.writeHead(404).end();
    if (request.headers.authorization || request.headers.cookie ||
        request.headers["content-type"]?.split(";")[0] !== "application/json" ||
        Number(request.headers["content-length"]) > limit) return reply.writeHead(400).end();
    if (busy) return reply.writeHead(503).end();
    busy = true;
    try {
      const text = await readBody(request);
      const result = text && await evaluateIsolated(text, artifact);
      if (!result) return reply.writeHead(400, { connection: "close" }).end();
      reply.writeHead(200, { "content-type": "application/json" }).end(result);
    } catch { reply.writeHead(503).end(); }
    finally { busy = false; }
  };
}

function start() {
  const env = process.env;
  if (env.DRAFT_REVIEW_SIGNING_KEY_FILE || env.AUTH_SECRET) throw new Error("Run the evaluator separately from the Hub signer.");
  const program = readFileSync(__filename, "utf8");
  const digest = sha256(program);
  if (digest !== env.DRAFT_EVALUATOR_DIGEST || !/^[a-f0-9]{64}$/.test(env.DRAFT_EVALUATOR_CLIENT_SHA256 ?? "")) {
    throw new Error("Configure the evaluator artifact and API client certificate pins.");
  }
  const server = createServer({
    cert: readFileSync(env.DRAFT_EVALUATOR_CERT_FILE), key: readFileSync(env.DRAFT_EVALUATOR_KEY_FILE),
    ca: readFileSync(env.DRAFT_EVALUATOR_CLIENT_CA_FILE), requestCert: true, rejectUnauthorized: true,
    minVersion: "TLSv1.2", requestTimeout: 15_000, headersTimeout: 10_000,
  }, handler(env.DRAFT_EVALUATOR_CLIENT_SHA256, { digest, program }));
  server.listen(Number(env.DRAFT_EVALUATOR_PORT ?? 8443), env.DRAFT_EVALUATOR_HOST ?? "127.0.0.1", () => {
    process.stdout.write(JSON.stringify({ port: server.address().port, evaluatorDigest: digest }) + "\n");
  });
}

if (isMainThread) start();
else {
  try {
    const reply = JSON.stringify(evaluateReview(workerData.text, workerData.digest));
    parentPort.postMessage(Buffer.byteLength(reply) <= limit ? reply : null);
  } catch (error) {
    if (!(error instanceof InvalidReview || error instanceof SyntaxError)) throw new Error("Evaluation unavailable.");
    parentPort.postMessage(null);
  }
}
