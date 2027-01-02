import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { PublishedPage } from "../published-page";

const { getPublished } = vi.hoisted(() => ({ getPublished: vi.fn() }));

vi.mock("@/lib/endatix-api", () => ({
  EndatixApi: class {
    legal = { getPublished };
  },
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

const props = { kind: "terms", title: "Terms of Use" } as const;

describe("PublishedPage", () => {
  it("shows the current version", async () => {
    getPublished.mockResolvedValue(
      ApiResult.success({
        number: 4,
        effectiveAt: "2027-02-01T00:00:00Z",
        markdown: "Published words.",
      }),
    );

    render(await PublishedPage(props));

    expect(getPublished).toHaveBeenCalledWith("terms");
    expect(screen.getByRole("heading", { name: "Terms of Use" })).toBeTruthy();
    expect(screen.getByText("Published words.")).toBeTruthy();
  });

  it("is not found before the first publication", async () => {
    getPublished.mockResolvedValue(ApiResult.notFoundError());

    await expect(PublishedPage(props)).rejects.toThrow("NOT_FOUND");
  });

  it("says so when the text cannot be read", async () => {
    getPublished.mockResolvedValue(ApiResult.serverError("Boom."));

    render(await PublishedPage(props));

    expect(screen.getByText(/temporarily unavailable/)).toBeTruthy();
  });
});
