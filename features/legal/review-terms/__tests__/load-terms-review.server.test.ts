import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { loadTermsReview } from "../load-terms-review.server";

const { standingMock, publishedMock, gateMock } = vi.hoisted(() => ({
  standingMock: vi.fn(),
  publishedMock: vi.fn(),
  gateMock: vi.fn(),
}));

vi.mock("../../shared/require-legal-api.server", () => ({
  requireLegalApi: gateMock,
}));

const terms = {
  kind: "terms",
  number: 4,
  change: "material",
  textHash: "cd34",
  publishedAt: "2026-12-20T10:00:00Z",
  effectiveAt: "2027-02-01T00:00:00Z",
  markdown:
    "# Terms\n\nBy accepting you confirm you may act for your organization.",
};

function standing(overrides: Record<string, unknown> = {}) {
  return ApiResult.success({
    pending: "material",
    current: {
      number: 4,
      change: "material",
      textHash: "cd34",
      effectiveAt: terms.effectiveAt,
    },
    lastAcceptedNumber: 3,
    inForce: false,
    canAccept: true,
    ...overrides,
  });
}

describe("loadTermsReview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gateMock.mockResolvedValue(
      Result.success({
        legal: { getStanding: standingMock, getPublished: publishedMock },
      }),
    );
    publishedMock.mockResolvedValue(ApiResult.success(terms));
    standingMock.mockResolvedValue(standing());
  });

  it("offers a tenant Admin the current version to accept", async () => {
    await expect(loadTermsReview()).resolves.toEqual({
      state: "ready",
      terms,
      action: "accept",
    });
    expect(publishedMock).toHaveBeenCalledWith("terms");
  });

  it("offers a pending minor version too", async () => {
    standingMock.mockResolvedValue(standing({ pending: "minor" }));

    await expect(loadTermsReview()).resolves.toMatchObject({
      action: "accept",
    });
  });

  it("says nothing is pending once accepted", async () => {
    standingMock.mockResolvedValue(
      standing({ pending: "none", lastAcceptedNumber: 4 }),
    );

    await expect(loadTermsReview()).resolves.toMatchObject({
      action: "accepted",
    });
  });

  it("lets a member read but not accept", async () => {
    standingMock.mockResolvedValue(standing({ canAccept: false }));

    await expect(loadTermsReview()).resolves.toMatchObject({
      action: "admin-only",
    });
  });

  it("explains when no Terms are published", async () => {
    publishedMock.mockResolvedValue(
      ApiResult.httpStatusError(404, "Legal document not found."),
    );

    await expect(loadTermsReview()).resolves.toEqual({
      state: "unavailable",
      message: "No Terms are published yet.",
    });
  });

  it.each([
    [
      "the Terms",
      () => publishedMock.mockResolvedValue(ApiResult.serverError()),
    ],
    [
      "the standing",
      () => standingMock.mockResolvedValue(ApiResult.serverError()),
    ],
  ])("asks to retry when %s cannot be read", async (_, fail) => {
    fail();

    await expect(loadTermsReview()).resolves.toEqual({
      state: "unavailable",
      message: "The Terms are temporarily unavailable. Try again.",
    });
  });

  it("is off while the flags are off", async () => {
    gateMock.mockResolvedValue(Result.error("off"));

    await expect(loadTermsReview()).resolves.toEqual({ state: "off" });
    expect(standingMock).not.toHaveBeenCalled();
  });
});
