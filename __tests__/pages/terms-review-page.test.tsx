import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import TermsReviewPage from "@/app/(main)/settings/terms/page";
import PrivacyNoticePage from "@/app/(main)/settings/terms/privacy/page";

const { loadMock, gateMock, privacyMock } = vi.hoisted(() => ({
  loadMock: vi.fn(),
  gateMock: vi.fn(),
  privacyMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/features/legal/review-terms/load-terms-review.server", () => ({
  loadTermsReview: loadMock,
}));
vi.mock("@/features/legal/shared/require-legal-api.server", () => ({
  requireLegalApi: gateMock,
}));
vi.mock("@/features/legal/review-terms/accept-terms.action", () => ({
  acceptTerms: vi.fn(),
}));

const terms = {
  kind: "terms",
  number: 4,
  change: "material",
  textHash: "cd34",
  publishedAt: "2026-12-20T10:00:00Z",
  effectiveAt: "2027-02-01T12:00:00Z",
  markdown: "# Terms of Service\n\nYou may act for your organization.",
} as const;

const params = (returnUrl?: string) => ({
  searchParams: Promise.resolve({ returnUrl }),
});

describe("Terms review page", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is not found while the flags are off", async () => {
    loadMock.mockResolvedValue({ state: "off" });

    await expect(TermsReviewPage(params())).rejects.toThrow("NOT_FOUND");
  });

  it("explains when the Terms cannot be read", async () => {
    loadMock.mockResolvedValue({
      state: "unavailable",
      message: "No Terms are published yet.",
    });

    render(await TermsReviewPage(params()));

    expect(screen.getByText("No Terms are published yet.")).toBeTruthy();
  });

  it("shows the Terms with one accept button and a Privacy notice link", async () => {
    loadMock.mockResolvedValue({ state: "ready", terms, action: "accept" });

    render(await TermsReviewPage(params("/forms/42")));

    expect(
      screen.getByRole("heading", { name: "Terms of Service" }),
    ).toBeTruthy();
    expect(screen.getByText(/^Version 4 ·/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Privacy notice/ }).getAttribute("href"),
    ).toBe("/settings/terms/privacy");
    expect(
      screen.getByRole("button", { name: "Accept for your organization" }),
    ).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it.each([
    ["accepted", "Your organization has nothing to accept."],
    ["admin-only", "Only an organization admin can accept the Terms."],
  ])("says why there is nothing to accept when %s", async (action, text) => {
    loadMock.mockResolvedValue({ state: "ready", terms, action });

    render(await TermsReviewPage(params("https://outside.example")));

    expect(screen.getByRole("status").textContent).toContain(text);
    expect(
      screen.getByRole("link", { name: "Back to work" }).getAttribute("href"),
    ).toBe("/forms");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Privacy notice page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gateMock.mockResolvedValue(
      Result.success({ legal: { getPublished: privacyMock } }),
    );
  });

  it("is not found while the flags are off", async () => {
    gateMock.mockResolvedValue(Result.error("off"));

    await expect(PrivacyNoticePage()).rejects.toThrow("NOT_FOUND");
  });

  it("shows the published Privacy notice", async () => {
    privacyMock.mockResolvedValue(
      ApiResult.success({
        ...terms,
        kind: "privacy",
        number: 2,
        markdown: "We process account data.",
      }),
    );

    render(await PrivacyNoticePage());

    expect(privacyMock).toHaveBeenCalledWith("privacy");
    expect(
      screen.getByRole("heading", { name: "Privacy notice" }),
    ).toBeTruthy();
    expect(screen.getByText("We process account data.")).toBeTruthy();
  });

  it("explains when the Privacy notice cannot be read", async () => {
    privacyMock.mockResolvedValue(ApiResult.httpStatusError(503));

    render(await PrivacyNoticePage());

    expect(
      screen.getByText(
        "The Privacy notice is temporarily unavailable. Try again.",
      ),
    ).toBeTruthy();
  });
});
