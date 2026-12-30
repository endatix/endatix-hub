import { unstable_getResponseFromNextConfig as respond } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import { platformRedirects } from "@/features/platform-admin/platform-redirects";

const moved: [string, string][] = [
  ["/admin", "/platform"],
  ["/admin/tenants", "/platform/tenants"],
  ["/admin/signup-requests", "/platform/signup-requests"],
  ["/admin/platform-admins", "/platform/admins"],
  ["/admin/auth", "/platform/configuration/auth"],
  ["/admin/email", "/platform/configuration/email"],
  ["/admin/storage", "/platform/configuration/storage"],
  ["/admin/environment", "/platform/configuration/environment"],
  ["/platform/configuration", "/platform/configuration/auth"],
];

function open(path: string) {
  return respond({
    url: `https://hub.test${path}`,
    nextConfig: { redirects: async () => platformRedirects },
  });
}

describe("platform redirects", () => {
  it.each(moved)("sends %s to %s with its search", async (from, to) => {
    // Act
    const response = await open(`${from}?search=a%26b&page=3`);

    // Assert
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `https://hub.test${to}?search=a%26b&page=3`,
    );
  });

  it.each(["/admin/agents", "/admin/agents/create", "/settings/security"])(
    "leaves %s where it is",
    async (path) => {
      // Act
      const response = await open(path);

      // Assert
      expect(response.headers.get("location")).toBeNull();
    },
  );
});
