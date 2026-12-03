import {
  buildHubStorageReadUrlsBody,
  buildPublicStorageReadUrlsBody,
  type StorageReadPurpose,
} from "./storage-read-request";
import { pickStorageReadEndpoint } from "./storage-api-policy";
import type { StorageReadRuntime } from "./storage-read-runtime";
import type { ReadUrlsResponse } from "../use-cases/resolve-read-urls/resolve-read-urls";

export type {
  StorageApiPolicy,
  StorageReadRuntime,
} from "./storage-read-runtime";

function readRequestBody(
  urls: string[],
  runtime: StorageReadRuntime,
  purpose?: StorageReadPurpose,
) {
  return runtime.policyName === "public"
    ? buildPublicStorageReadUrlsBody(urls, runtime, purpose)
    : buildHubStorageReadUrlsBody(urls, runtime);
}

export {
  pickStorageReadEndpoint,
  pickStorageDeleteEndpoint,
} from "./storage-api-policy";

export async function fetchStorageReadUrls(
  urls: string[],
  runtime: StorageReadRuntime | null,
  purpose?: StorageReadPurpose,
): Promise<ReadUrlsResponse | null> {
  if (runtime === null) {
    return null;
  }

  const body = readRequestBody(urls, runtime, purpose);

  try {
    const res = await fetch(pickStorageReadEndpoint(runtime.policyName), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      return null;
    }

    return (await res.json()) as ReadUrlsResponse;
  } catch {
    return null;
  }
}
