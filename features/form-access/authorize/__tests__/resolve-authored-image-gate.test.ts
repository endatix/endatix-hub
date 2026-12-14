import { beforeEach, describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";

const { mockGetToken, mockCookies } = vi.hoisted(() => ({
  mockGetToken: vi.fn(),
  mockCookies: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: mockCookies,
}));

vi.mock("@/features/public-form/infrastructure/cookie-store", () => {
  const FormTokenCookieStore = vi.fn().mockImplementation(function () {
    return { getToken: mockGetToken };
  });
  return {
    FormTokenCookieStore: Object.assign(FormTokenCookieStore, {
      forRespondent: () => ({ getToken: mockGetToken }),
    }),
  };
});

import { resolveAuthoredImageGate } from "../resolve-authored-image-gate";

describe("resolveAuthoredImageGate", () => {
  beforeEach(() => {
    mockCookies.mockResolvedValue({});
    mockGetToken.mockReturnValue(Result.success("cookie-sub-token"));
  });

  it("takes the authored image credential and its kind from the selected cookie", async () => {
    // Arrange
    const token = "22.1893456000.s.stamp~sig";
    mockGetToken.mockReturnValue(Result.success(token));

    // Act
    const result = await resolveAuthoredImageGate(
      { formId: "100", tokenType: "SubmissionToken" },
      null,
    );

    // Assert
    expect(result).toEqual(
      Result.success({ formId: "100", token, tokenType: "AccessToken" }),
    );
  });

  it("rejects inconsistent explicit credential metadata instead of selecting a cookie", async () => {
    // Act
    const result = await resolveAuthoredImageGate(
      {
        formId: "100",
        token: "abc123",
        tokenType: "AccessToken",
      },
      null,
    );

    // Assert
    expect(Result.isError(result)).toBe(true);
    expect(mockGetToken).not.toHaveBeenCalled();
  });
});
