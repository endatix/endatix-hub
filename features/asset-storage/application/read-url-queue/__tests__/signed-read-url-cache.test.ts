import { describe, expect, it } from "vitest";
import { SignedReadUrlCache } from "../signed-read-url-cache";

const receivedAt = Date.parse("2026-12-02T10:00:00Z");
const url = "https://store/content/f/1/a.png?grant=abc";
const hour = 3_600;

function cacheAt(start: number) {
  const clock = { now: start };
  return { clock, cache: new SignedReadUrlCache(() => clock.now) };
}

describe("SignedReadUrlCache", () => {
  it("serves a grant until a quarter of the time to its expiry is left", () => {
    // Arrange
    const { clock, cache } = cacheAt(receivedAt);
    cache.set("form-1|a", {
      url,
      expiresOn: "2026-12-02T10:04:00Z",
      expiresInSeconds: hour,
    });

    // Act
    clock.now = receivedAt + 179_999;
    const fresh = cache.get("form-1|a");
    clock.now = receivedAt + 180_000;
    const stale = cache.get("form-1|a");

    // Assert
    expect([fresh, stale]).toEqual([url, undefined]);
  });

  it("caps the lifetime at the signed one when the server clock runs ahead", () => {
    // Arrange
    const { clock, cache } = cacheAt(receivedAt);
    cache.set("form-1|a", {
      url,
      expiresOn: "2026-12-02T11:00:00Z",
      expiresInSeconds: 240,
    });

    // Act
    clock.now = receivedAt + 179_999;
    const fresh = cache.get("form-1|a");
    clock.now = receivedAt + 180_000;
    const stale = cache.get("form-1|a");

    // Assert
    expect([fresh, stale]).toEqual([url, undefined]);
  });

  it("counts the lifetime from receipt, so an older grant keeps its age", () => {
    // Arrange
    const { clock, cache } = cacheAt(receivedAt);
    cache.set("form-1|a", {
      url,
      expiresOn: "2026-12-02T10:00:40Z",
      expiresInSeconds: hour,
    });

    // Act
    clock.now = receivedAt + 30_000;

    // Assert
    expect(cache.get("form-1|a")).toBeUndefined();
  });

  it.each([
    ["no expiry", undefined],
    ["an unparsable expiry", "soon"],
    ["an expiry already past", "2026-12-02T09:00:00Z"],
    ["an expiry at receipt", "2026-12-02T10:00:00Z"],
  ])("does not cache a grant with %s", (_label, expiresOn) => {
    // Arrange
    const { cache } = cacheAt(receivedAt);

    // Act
    cache.set("form-1|a", { url, expiresOn, expiresInSeconds: hour });

    // Assert
    expect(cache.get("form-1|a")).toBeUndefined();
  });

  it.each([
    ["no signed lifetime", undefined],
    ["a zero signed lifetime", 0],
    ["a negative signed lifetime", -60],
    ["a signed lifetime that is not a number", Number.NaN],
  ])("does not cache a grant with %s", (_label, expiresInSeconds) => {
    // Arrange
    const { cache } = cacheAt(receivedAt);

    // Act
    cache.set("form-1|a", {
      url,
      expiresOn: "2026-12-02T10:04:00Z",
      expiresInSeconds,
    });

    // Assert
    expect(cache.get("form-1|a")).toBeUndefined();
  });

  it("keeps grants for different keys apart", () => {
    // Arrange
    const { cache } = cacheAt(receivedAt);
    cache.set("form-1|a", {
      url,
      expiresOn: "2026-12-02T10:04:00Z",
      expiresInSeconds: hour,
    });

    // Act & Assert
    expect(cache.get("form-2|a")).toBeUndefined();
  });

  it("reports whether it kept a grant, and forgets one that is deleted", () => {
    // Arrange
    const { cache } = cacheAt(receivedAt);
    const signed = { url, expiresOn: "2026-12-02T10:04:00Z", expiresInSeconds: hour };

    // Act
    const kept = cache.set("form-1|a", signed);
    const refused = cache.set("form-1|b", { url });
    cache.delete("form-1|a");

    // Assert
    expect([kept, refused, cache.get("form-1|a")]).toEqual([true, false, undefined]);
  });
});
