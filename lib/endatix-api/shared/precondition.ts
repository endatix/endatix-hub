import type { z } from "zod";
import { ApiResult, isPreconditionFailed } from "./api-result";

/** A decimal Version, bare (`7`) or as its strong ETag (`"7"`); a weak `W/` tag is not one. */
const VERSION_OR_STRONG_TAG = /^("?)(\d{1,19})\1$/;

export type IfMatchHeaders = { headers: { "If-Match": string } };

/**
 * The `If-Match` header of a write guarded by the version the caller read (ARCHITECTURE.md, If-Match row).
 * Takes the bare version or its strong ETag, so a 412's `version` or `eTag` can be sent back as is.
 * Anything else is a validation error, returned before the call: the API would answer it with 400.
 */
export function ifMatch(version: string): ApiResult<IfMatchHeaders> {
  const match = VERSION_OR_STRONG_TAG.exec(version);
  if (!match) return ApiResult.validationError("Invalid version.");
  return ApiResult.success({ headers: { "If-Match": `"${match[2]}"` } });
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
