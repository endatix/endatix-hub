/** A grant is renewed once less than this share of its lifetime is left, so a page never shows an expired one. */
export const SIGNED_URL_REFRESH_SHARE = 0.25;

/** `20261202T100000Z` (SigV4 basic format) to epoch ms. */
function parseAmzDate(value: string | null): number {
  const parts = value?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (!parts) return Number.NaN;
  const [, year, month, day, hour, minute, second] = parts;
  return Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
}

/** The shorter of the lifetime counted from receipt and from the signing date: skew never extends it, an older grant keeps its age. */
function s3LifetimeMs(params: URLSearchParams, now: number): number | null {
  const seconds = params.get("X-Amz-Expires");
  if (!seconds) return null;
  const lifetime = Number(seconds) * 1000;
  return Math.min(
    lifetime,
    parseAmzDate(params.get("X-Amz-Date")) + lifetime - now,
  );
}

function sasLifetimeMs(params: URLSearchParams, now: number): number | null {
  const expiry = params.get("se");
  return expiry ? Date.parse(expiry) - now : null;
}

/** Time left on a signed read URL, or null when it carries no usable expiry. */
function signedUrlLifetimeMs(url: string, now: number): number | null {
  if (!URL.canParse(url)) return null;
  const params = new URL(url).searchParams;
  const lifetime = s3LifetimeMs(params, now) ?? sasLifetimeMs(params, now);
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
