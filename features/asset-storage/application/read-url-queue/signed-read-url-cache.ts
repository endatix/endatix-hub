/** A grant is renewed once less than this share of its lifetime is left, so a page never shows an expired one. */
export const SIGNED_URL_REFRESH_SHARE = 0.25;

/** Time from receipt to the grant's expiry, or null when it carries no usable expiry. */
function lifetimeFromReceipt(
  expiresOn: string | undefined,
  receivedAt: number,
): number | null {
  const lifetime = Date.parse(expiresOn ?? "") - receivedAt;
  return Number.isFinite(lifetime) && lifetime > 0 ? lifetime : null;
}

/**
 * Signed read URLs by caller key, each kept until {@link SIGNED_URL_REFRESH_SHARE} of its lifetime is left.
 * The expiry comes from the read-urls response; the lifetime is counted from receipt, so an older grant keeps its age.
 */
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

  /** Caches a grant whose `expiresOn` (ISO 8601) is still ahead; an unsigned URL (no expiry) is never cached. */
  set(key: string, url: string, expiresOn: string | undefined): void {
    const now = this.now();
    const lifetime = lifetimeFromReceipt(expiresOn, now);
    if (lifetime === null) return;
    this.entries.set(key, {
      url,
      freshUntil: now + lifetime * (1 - SIGNED_URL_REFRESH_SHARE),
    });
  }
}
