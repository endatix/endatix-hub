import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { loadTermsReview } from "../terms-review.server";

const { standingMock, publishedMock, enabledMock } = vi.hoisted(() => ({
  standingMock: vi.fn(),
  publishedMock: vi.fn(),
  enabledMock: vi.fn(),
}));

vi.mock("@/lib/feature-flags/flags", () => ({
  termsAcceptanceEnabled: enabledMock,
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    legal = { getStanding: standingMock, getPublished: publishedMock };
  },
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
    enabledMock.mockResolvedValue(true);
    publishedMock.mockResolvedValue(ApiResult.success(terms));
    standingMock.mockResolvedValue(standing());
  });

  it("offers a tenant Admin the current version to accept", async () => {
    await expect(loadTermsReview("token")).resolves.toEqual({
      state: "ready",
      terms,
      action: "accept",
    });
    expect(publishedMock).toHaveBeenCalledWith("terms");
  });

  it("offers a pending minor version too", async () => {
    standingMock.mockResolvedValue(standing({ pending: "minor" }));

    await expect(loadTermsReview("token")).resolves.toMatchObject({
      action: "accept",
    });
  });

  it("says nothing is pending once accepted", async () => {
    standingMock.mockResolvedValue(
      standing({ pending: "none", lastAcceptedNumber: 4 }),
    );

    await expect(loadTermsReview("token")).resolves.toMatchObject({
      action: "accepted",
    });
  });

  it("lets a member read but not accept", async () => {
    standingMock.mockResolvedValue(standing({ canAccept: false }));

    await expect(loadTermsReview("token")).resolves.toMatchObject({
      action: "admin-only",
    });
  });

  it("explains when no Terms are published", async () => {
    publishedMock.mockResolvedValue(
      ApiResult.notFoundError("Legal document not found."),
    );

    await expect(loadTermsReview("token")).resolves.toEqual({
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

    await expect(loadTermsReview("token")).resolves.toEqual({
      state: "unavailable",
      message: "The Terms are temporarily unavailable. Try again.",
    });
  });

  it("is off while the flags are off", async () => {
    enabledMock.mockResolvedValue(false);

    await expect(loadTermsReview("token")).resolves.toEqual({ state: "off" });
    expect(standingMock).not.toHaveBeenCalled();
  });
});
