import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { readLegalLinks } from "../read-legal-links.server";

const { getPublished, brandLinks } = vi.hoisted(() => ({
  getPublished: vi.fn(),
  brandLinks: vi.fn(),
}));

vi.mock("@/lib/endatix-api", () => ({
  EndatixApi: class {
    legal = { getPublished };
  },
}));
vi.mock("@/lib/branding/server", () => ({
  getBrand: async () => ({ links: brandLinks() }),
}));

describe("readLegalLinks", () => {
  beforeEach(() => {
    brandLinks.mockReturnValue({
      terms: "https://acme.example/terms",
      privacy: "https://acme.example/privacy",
    });
  });

  it("links the published pages", async () => {
    getPublished.mockResolvedValue(ApiResult.success({ number: 1 }));

    await expect(readLegalLinks()).resolves.toEqual({
      terms: "/terms",
      privacy: "/privacy",
    });
  });

  it("falls back to the brand's links for what is not published", async () => {
    getPublished.mockImplementation(async (kind: string) =>
      kind === "terms"
        ? ApiResult.success({ number: 1 })
        : ApiResult.notFoundError(),
    );

    await expect(readLegalLinks()).resolves.toEqual({
      terms: "/terms",
      privacy: "https://acme.example/privacy",
    });
  });

  it("keeps the published pages when the read fails", async () => {
    getPublished.mockResolvedValue(ApiResult.serverError("Boom."));

    await expect(readLegalLinks()).resolves.toEqual({
      terms: "/terms",
      privacy: "/privacy",
    });
  });

  it("has no link when nothing is published and the brand has none", async () => {
    getPublished.mockResolvedValue(ApiResult.notFoundError());
    brandLinks.mockReturnValue({});

    await expect(readLegalLinks()).resolves.toEqual({});
  });
});
