import { vi } from "vitest";

/** The signed URL `stubSignedReads` grants for `url`. */
export function signedUrl(url: string): string {
  return `${url}?signature=temporary`;
}

/**
 * Stubs `fetch` so every storage read-URL request (prefetched `urls` and `richTextImages`) is
 * granted at `signedUrl` with a 15-minute lifetime, as the read-urls route answers: the read queue
 * caches only a grant that carries its expiry. Call it in `beforeEach`: `unstubGlobals` removes it
 * before every test.
 */
export function stubSignedReads() {
  const fetchRead = vi.fn((_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    const urls: string[] = [...(body.urls ?? []), ...(body.richTextImages ?? [])];
    const expiresOn = new Date(Date.now() + 900_000).toISOString();
    return Promise.resolve(Response.json({
      resolved: Object.fromEntries(urls.map((url) => [url, { url: signedUrl(url), expiresOn, expiresInSeconds: 900 }])),
    }));
  });
  vi.stubGlobal("fetch", fetchRead);
  return fetchRead;
}

/** Holds every read until the returned function runs, so a test can see an image while it is being signed. */
export function holdSignedReads(fetchRead: ReturnType<typeof stubSignedReads>): () => void {
  const grant = Promise.withResolvers<void>();
  const answer = fetchRead.getMockImplementation()!;
  fetchRead.mockImplementation(async (...call) => {
    await grant.promise;
    return answer(...call);
  });
  return grant.resolve;
}
