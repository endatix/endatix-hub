/** A grant is renewed once less than this share of its lifetime is left, so a page never shows an expired one. */
export const SIGNED_URL_REFRESH_SHARE = 0.25;

function s3LifetimeMs(params: URLSearchParams): number | null {
  const seconds = params.get("X-Amz-Expires");
  return seconds ? Number(seconds) * 1000 : null;
}

function sasLifetimeMs(params: URLSearchParams, now: number): number | null {
  const expiry = params.get("se");
  return expiry ? Date.parse(expiry) - now : null;
}

/** Time left on a signed read URL (S3 from receipt, so client clock skew does not count), or null when it has none. */
function signedUrlLifetimeMs(url: string, now: number): number | null {
  if (!URL.canParse(url)) return null;
  const params = new URL(url).searchParams;
  const lifetime = s3LifetimeMs(params) ?? sasLifetimeMs(params, now);
  return lifetime !== null && Number.isFinite(lifetime) && lifetime > 0
    ? lifetime
    : null;
}

/** Signed read URLs by caller key, each kept until {@link SIGNED_URL_REFRESH_SHARE} of its lifetime is left. */
export class SignedReadUrlCache {
  private readonly entries = new Map<
    string,
    { url: string; freshUntil: number }
  >();

  constructor(private readonly now: () => number = Date.now) {}

  get(key: string): string | undefined {
    const entry = this.entries.get(key);
    if (entry && this.now() < entry.freshUntil) return entry.url;
    this.entries.delete(key);
    return undefined;
  }

  set(key: string, url: string): void {
    const now = this.now();
    const lifetime = signedUrlLifetimeMs(url, now);
    if (lifetime === null) return;
    this.entries.set(key, {
      url,
      freshUntil: now + lifetime * (1 - SIGNED_URL_REFRESH_SHARE),
    });
  }
}
