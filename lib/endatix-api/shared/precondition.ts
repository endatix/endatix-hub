import type { z } from "zod";
import { isPreconditionFailed, type ApiResult } from "./api-result";

/**
 * The `If-Match` header of a write guarded by the version the caller read (ARCHITECTURE.md, If-Match row).
 * Takes the bare version or its strong ETag (`"7"`), so a 412's `version` or `eTag` can be sent back as is.
 */
export function ifMatch(version: string): { headers: { "If-Match": string } } {
  const bare = version.replace(/^"(.*)"$/, "$1");
  return { headers: { "If-Match": `"${bare}"` } };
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
