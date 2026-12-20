import { describe, expect, it } from "vitest";
import { clientStorageConfig } from "./test-storage-config";
import { contentObjectKey } from "../utils";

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

  it("resolves dot segments the way the URL, and so the signed object, does", () => {
    // Act & Assert
    expect(contentObjectKey(`${base}/f/1/%2E%2E/2/logo.png`, config)).toBe("content/f/2/logo.png");
  });

  it.each([
    ["an encoded path separator", `${base}/f%2F1%2Flogo.png`],
    ["a malformed escape", `${base}/f/1/%E0%A4%A.png`],
    ["a user file", `https://${config.hostName}/user-files/s/1/2/a.png`],
    ["another host", "https://elsewhere.example/content/f/1/logo.png"],
  ])("names no object for %s", (_name, link) => {
    // Act & Assert
    expect(contentObjectKey(link, config)).toBeNull();
  });
});
