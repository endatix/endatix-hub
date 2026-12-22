import type { z } from "zod";
import { ApiResult } from "./api-result";

/** The reply parsed by its schema: a body that is not the shape the API documents is refused, not passed on as typed. */
export function checked<T>(
  result: ApiResult<unknown>,
  schema: z.ZodType<T>,
  what: string,
): ApiResult<T> {
  if (!result.success) return result;
  const parsed = schema.safeParse(result.data);
  if (parsed.success) return ApiResult.success(parsed.data);
  return ApiResult.jsonParseError(`Could not read the ${what}.`);
}
