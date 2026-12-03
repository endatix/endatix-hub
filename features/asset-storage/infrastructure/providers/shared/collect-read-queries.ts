import type { ReadTokenQuery } from "../../core/storage-operation-types";

/** Signs each resource in turn and keeps only its query, keyed by resource name. */
export async function collectReadQueries(
  resourceNames: string[],
  sign: (resourceName: string) => Promise<ReadTokenQuery>,
): Promise<Record<string, string>> {
  const readTokens: Record<string, string> = {};
  for (const resourceName of resourceNames) {
    readTokens[resourceName] = (await sign(resourceName)).query;
  }
  return readTokens;
}
