import { describe, expect, it } from "vitest";
import { SignedReadUrlCache } from "../signed-read-url-cache";

const signedAt = Date.parse("2026-12-02T10:00:00Z");
const s3 = (expiresSeconds: number, date = "20261202T100000Z") =>
  `https://bucket.s3.amazonaws.com/content/f/1/a.png?X-Amz-Date=${date}&X-Amz-Expires=${expiresSeconds}&X-Amz-Signature=abc`;
const sas = (expiresAt: string) =>
  `https://account.blob.core.windows.net/content/f/1/a.png?sv=2024-01-01&se=${encodeURIComponent(expiresAt)}&sig=abc`;

function cacheAt(start: number) {
  const clock = { now: start };
  return { clock, cache: new SignedReadUrlCache(() => clock.now) };
}

describe("SignedReadUrlCache", () => {
  it("counts an older S3 grant's lifetime from its signing date", () => {
    // Arrange
    const { clock, cache } = cacheAt(signedAt + 20_000);
    cache.set("form-1|a", s3(60));

    // Act
    clock.now = signedAt + 50_000;

    // Assert
    expect(cache.get("form-1|a")).toBeUndefined();
  });

  it("serves an S3 grant until a quarter of its lifetime is left", () => {
    // Arrange
    const { clock, cache } = cacheAt(signedAt);
    cache.set("form-1|a", s3(60));

    // Act
    clock.now = signedAt + 44_999;
    const fresh = cache.get("form-1|a");
    clock.now = signedAt + 45_000;
    const stale = cache.get("form-1|a");

    // Assert
    expect([fresh, stale]).toEqual([s3(60), undefined]);
  });

  it("serves an Azure SAS grant until a quarter of the time to its expiry is left", () => {
    // Arrange
    const start = signedAt;
    const { clock, cache } = cacheAt(start);
    cache.set("form-1|a", sas("2026-12-02T10:04:00Z"));

    // Act
    clock.now = start + 179_999;
    const fresh = cache.get("form-1|a");
    clock.now = start + 180_000;
    const stale = cache.get("form-1|a");

    // Assert
    expect([fresh, stale]).toEqual([sas("2026-12-02T10:04:00Z"), undefined]);
  });

  it.each([
    ["no expiry", "https://store/content/f/1/a.png?signature=temporary"],
    ["an expired SAS", sas("2026-12-02T09:00:00Z")],
    ["a malformed S3 lifetime", s3(Number.NaN)],
    [
      "an S3 grant signed before its lifetime ran out",
      s3(3600, "20261202T080000Z"),
    ],
  ])("does not cache a grant with %s", (_label, url) => {
    // Arrange
    const { cache } = cacheAt(signedAt);

    // Act
    cache.set("form-1|a", url);

    // Assert
    expect(cache.get("form-1|a")).toBeUndefined();
  });

  it("keeps grants for different keys apart", () => {
    // Arrange
    const { cache } = cacheAt(signedAt);
    cache.set("form-1|a", s3(60));

    // Act & Assert
    expect(cache.get("form-2|a")).toBeUndefined();
  });
});
