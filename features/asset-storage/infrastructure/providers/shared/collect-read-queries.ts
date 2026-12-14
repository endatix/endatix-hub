import type { ReadTokenQuery } from "../../core/storage-operation-types";

/** Signs every resource concurrently and keeps only its query, keyed by resource name. */
export async function collectReadQueries(
  resourceNames: string[],
  sign: (resourceName: string) => Promise<ReadTokenQuery>,
): Promise<Record<string, string>> {
  const entries = await Promise.all(
    resourceNames.map(
      async (resourceName) =>
        [resourceName, (await sign(resourceName)).query] as const,
    ),
  );
  return Object.fromEntries(entries);
}
