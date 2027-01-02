import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiErrorType, ApiResult } from "@/lib/endatix-api/shared/api-result";
import type { LegalDocumentDetail } from "@/lib/endatix-api/legal/types";
import { Result } from "@/lib/result";
import { requireLegalAdmin } from "../../shared/require-legal-admin.server";
import { setTermsRequiredAction } from "../set-required.action";

vi.mock("../../shared/require-legal-admin.server", () => ({
  requireLegalAdmin: vi.fn(),
}));

const legal = {
  setRequired: vi.fn(),
  getDocument: vi.fn(),
  getVersion: vi.fn(),
};

const terms = (
  changes: Partial<LegalDocumentDetail> = {},
): LegalDocumentDetail => ({
  kind: "terms",
  version: "5",
  required: true,
  publishedNumber: 1,
  draftMarkdown: "Draft",
  hasUnpublishedChanges: false,
  current: null,
  ...changes,
});

describe("switching Required", () => {
  beforeEach(() => {
    vi.mocked(requireLegalAdmin).mockResolvedValue(
      Result.success({ legal: legal as never, userId: "7" }),
    );
  });

  it("answers with the document and its published text", async () => {
    // Arrange
    legal.setRequired.mockResolvedValue(
      ApiResult.success(terms({ draftMarkdown: null })),
    );
    legal.getVersion.mockResolvedValue(
      ApiResult.success({ markdown: "Published" }),
    );

    // Act
    const result = await setTermsRequiredAction(true, "4");

    // Assert
    expect(legal.setRequired).toHaveBeenCalledExactlyOnceWith(
      "terms",
      true,
      "4",
    );
    expect(result).toEqual(
      Result.success({ document: terms({ draftMarkdown: "Published" }) }),
    );
  });

  it("reads back a write whose answer was lost", async () => {
    // Arrange
    legal.setRequired.mockResolvedValue(
      ApiResult.networkError("Failed to fetch"),
    );
    legal.getDocument.mockResolvedValue(ApiResult.success(terms()));

    // Act
    const result = await setTermsRequiredAction(true, "4");

    // Assert
    expect(result).toEqual(Result.success({ document: terms() }));
  });

  it("says why it did not switch and returns where the document stands", async () => {
    // Arrange
    const now = terms({ required: false, version: "6" });
    legal.setRequired.mockResolvedValue({
      success: false,
      error: { type: ApiErrorType.PreconditionFailed, message: "Stale." },
    });
    legal.getDocument.mockResolvedValue(ApiResult.success(now));

    // Act
    const result = await setTermsRequiredAction(true, "4");

    // Assert
    expect(result).toEqual(
      Result.success({ document: now, message: expect.any(String) }),
    );
  });
});
