import { EMBED_RESERVED_QUERY_PARAMS } from "@/features/embed-form/embed-query-params";
import type { DynamicVariable } from "../types";

const IGNORED_PARAMS = new Set([
  "token",
  "theme",
  "language",
  "lang",
  ...EMBED_RESERVED_QUERY_PARAMS,
]);

/** The variables that the page's link sets. */
export function linkVariables(
  searchParams: URLSearchParams,
): Record<string, DynamicVariable> {
  const variables: Record<string, DynamicVariable> = {};

  searchParams.forEach((value, key) => {
    if (key.length > 0 && !IGNORED_PARAMS.has(key)) {
      variables[key] = value;
    }
  });

  return variables;
}
