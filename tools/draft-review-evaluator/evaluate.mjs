import { createHash } from "node:crypto";
import { applyPatch } from "@endatix/form-tools";

const documentBytes = 1024 * 1024;
const digest = text => createHash("sha256").update(text, "utf8").digest("hex");
export class InvalidReview extends Error {}
function invalid() { throw new InvalidReview("Invalid review input."); }

// Count all syntactic member names before JSON.parse collapses duplicates. Only
// string tokens followed by a colon are names (including escaped spellings).
function syntax(text) {
  let keys = 0;
  let depth = 0;
  for (const [token] of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[[\]{}]/gs)) {
    if (token.endsWith(":")) keys++;
    else if (token === "{" || token === "[") depth++;
    else if (token === "}" || token === "]") depth--;
    if (depth > 64) invalid();
  }
  return keys;
}

function numberIsStable(number, source) {
  return Number.isFinite(number) && Math.abs(number) < 2 ** 53 &&
    (number === 0 || Math.abs(number) >= 0.000001) && String(number) === source;
}

export function strictJson(text, limit = documentBytes) {
  if (typeof text !== "string" || Buffer.byteLength(text) > limit || !text.isWellFormed()) invalid();
  const keys = syntax(text);
  let parsedKeys = 0;
  const value = JSON.parse(text, (key, item, context) => {
    if (!key.isWellFormed() || (typeof item === "string" && !item.isWellFormed())) invalid();
    if (typeof item === "number" && !numberIsStable(item, context.source)) invalid();
    if (item && typeof item === "object" && !Array.isArray(item)) parsedKeys += Object.keys(item).length;
    return item;
  });
  if (keys !== parsedKeys) invalid();
  return value;
}

function decimal(text) {
  return typeof text === "string" && /^(?:0|[1-9]\d{0,18})$/.test(text) && BigInt(text) <= 9223372036854775807n;
}

function finding({ ruleId, severity, pointer, message }) {
  return { ruleId, severity, pointer, message };
}

export function evaluateReview(text, evaluatorDigest) {
  const request = strictJson(text, 4 * documentBytes);
  if (!request || Array.isArray(request) || typeof request !== "object") invalid();
  const { requestId, tenantId, formId, baseVersion, baseJson, operationsJson, baseDigest, operationsDigest } = request;
  if (Object.keys(request).length !== 8 || typeof requestId !== "string" ||
      !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(requestId)) invalid();
  if (![tenantId, formId, baseVersion].every(decimal) || tenantId === "0" || formId === "0") invalid();
  const base = strictJson(baseJson);
  const operations = strictJson(operationsJson);
  if (!base || typeof base !== "object" || Array.isArray(base)) invalid();
  if (!Array.isArray(operations) || operations.length === 0 || operations.length > 512) invalid();
  if (digest(baseJson) !== baseDigest || digest(operationsJson) !== operationsDigest) invalid();
  const result = applyPatch(base, operations);
  if (result.kind !== "preview") invalid();
  const candidateJson = JSON.stringify(result.candidate);
  if (Buffer.byteLength(candidateJson) > documentBytes) invalid();
  return { requestId, tenantId, formId, baseVersion, baseDigest, operationsDigest, candidateJson,
    findings: result.findings.map(finding), introduced: result.introduced.map(finding),
    reviewWarnings: result.reviewWarnings.map(finding), evaluatorDigest, surveyCoreVersion: SURVEY_CORE_VERSION };
}
