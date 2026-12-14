import type { ReadUrlGrant } from "./private-read-url-batch-queue";

/** A grant is renewed once less than this share of its lifetime is left, so a page never shows an expired one. */
export const SIGNED_URL_REFRESH_SHARE = 0.25;

/**
 * Time from receipt to the grant's expiry, capped at the lifetime the provider signed it with,
 * so a server clock running ahead never extends it. Null when either is missing or not positive.
 */
function lifetimeFromReceipt(
  { expiresOn, expiresInSeconds }: ReadUrlGrant,
  receivedAt: number,
): number | null {
  const untilExpiry = Date.parse(expiresOn ?? "") - receivedAt;
  const signed = (expiresInSeconds ?? Number.NaN) * 1_000;
  const lifetime = Math.min(untilExpiry, signed);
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

  /**
   * Caches a grant whose `expiresOn` (ISO 8601) is still ahead and reports whether it did;
   * an unsigned URL (no expiry) is never cached.
   */
  set(key: string, grant: ReadUrlGrant): boolean {
    const now = this.now();
    const lifetime = lifetimeFromReceipt(grant, now);
    if (lifetime === null) return false;
    this.entries.set(key, {
      url: grant.url,
      freshUntil: now + lifetime * (1 - SIGNED_URL_REFRESH_SHARE),
    });
    return true;
  }

  delete(key: string): void {
    this.entries.delete(key);
  }
}
