import type { z } from "zod";
import { isPreconditionFailed, type ApiResult } from "./api-result";

/** A decimal Version, bare (`7`) or as its strong ETag (`"7"`); a weak `W/` tag is not one. */
const VERSION_OR_STRONG_TAG = /^("?)(\d+)\1$/;

/**
 * The `If-Match` header of a write guarded by the version the caller read (ARCHITECTURE.md, If-Match row).
 * Takes the bare version or its strong ETag, so a 412's `version` or `eTag` can be sent back as is.
 * Throws on anything else: the API answers a malformed If-Match with 400, never the 412 retry flow.
 */
export function ifMatch(version: string): { headers: { "If-Match": string } } {
  const match = VERSION_OR_STRONG_TAG.exec(version);
  if (!match) {
    throw new Error(`If-Match needs a version or its strong ETag: ${version}`);
  }
  return { headers: { "If-Match": `"${match[2]}"` } };
}

/**
 * A 412's problem extension members, checked by the caller's schema: e.g. the resource
 * that won the race. `undefined` for any other result or a payload the schema rejects.
 */
export function preconditionPayload<T>(
  result: ApiResult<unknown>,
  schema: z.ZodType<T>,
): T | undefined {
  if (!isPreconditionFailed(result)) return undefined;
  const parsed = schema.safeParse(result.error.details?.payload);
  return parsed.success ? parsed.data : undefined;
}
