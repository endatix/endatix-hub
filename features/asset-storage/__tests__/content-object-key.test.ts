import { describe, expect, it } from "vitest";
import { clientStorageConfig } from "./test-storage-config";
import { contentObjectKey, contentObjectOf, contentObjectUrl } from "../utils";

describe("contentObjectKey", () => {
  const config = clientStorageConfig({ isPrivate: true });
  const base = `https://${config.hostName}/content`;

  it.each([
    ["the canonical link", `${base}/f/1/logo.png`],
    ["a link with a query string", `${base}/f/1/logo.png?v=2`],
    ["a link with a fragment", `${base}/f/1/logo.png#top`],
    ["an upper-case host and container", `https://${config.hostName.toUpperCase()}/CONTENT/f/1/logo.png`],
  ])("names the object of %s", (_name, link) => {
    // Act & Assert
    expect(contentObjectKey(link, config)).toBe("content/f/1/logo.png");
  });

  it("decodes percent-encoded key segments", () => {
    // Act & Assert
    expect(contentObjectKey(`${base}/f/1/my%20logo.png`, config)).toBe("content/f/1/my logo.png");
    expect(contentObjectKey(`${base}/f/1/my logo.png`, config)).toBe("content/f/1/my logo.png");
  });

  it.each(["%2E%2E", "%2e%2e", "%2e%2E"])(
    "resolves the dot segment %s the way the URL, and so the signed object, does",
    (dots) => {
      // Act & Assert
      expect(contentObjectKey(`${base}/f/1/${dots}/2/logo.png`, config)).toBe("content/f/2/logo.png");
    },
  );

  it("decodes a double-encoded separator once, to a literal key", () => {
    // Act & Assert
    expect(contentObjectKey(`${base}/f/1/a%252Fb.png`, config)).toBe("content/f/1/a%2Fb.png");
  });

  it.each([
    ["an encoded path separator", `${base}/f%2F1%2Flogo.png`],
    ["a malformed escape", `${base}/f/1/%E0%A4%A.png`],
    ["an encoded backslash", `${base}/f/1/a%5Cb.png`],
    ["a lower-case encoded path separator", `${base}/f/1/a%2fb.png`],
    ["a user file", `https://${config.hostName}/user-files/s/1/2/a.png`],
    ["another host", "https://elsewhere.example/content/f/1/logo.png"],
  ])("names no object for %s", (_name, link) => {
    // Act & Assert
    expect(contentObjectKey(link, config)).toBeNull();
  });
});

describe("contentObjectUrl", () => {
  const config = clientStorageConfig({ isPrivate: true });
  const base = `https://${config.hostName}/content`;

  it.each([
    ["RFC 3986 reserved marks", "f/1/a!b'c(d)e*f.png", `${base}/f/1/a%21b%27c%28d%29e%2Af.png`],
    ["spaces", "f/1/my logo.png", `${base}/f/1/my%20logo.png`],
    ["a literal percent", "f/1/a%2Fb.png", `${base}/f/1/a%252Fb.png`],
  ])("encodes %s in each key segment", (_name, key, expected) => {
    // Act & Assert
    expect(contentObjectUrl({ containerName: "content", key }, config)).toBe(expected);
  });

  it("round-trips a decoded key back to the same object", () => {
    // Arrange
    const object = contentObjectOf(`${base}/f/1/a!b(c).png?v=1`, config);

    // Act & Assert
    expect(object).toEqual({ containerName: "content", key: "f/1/a!b(c).png" });
    expect(contentObjectKey(contentObjectUrl(object!, config), config)).toBe("content/f/1/a!b(c).png");
  });
});
