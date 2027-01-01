import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadLegalDraft } from "@/features/legal/edit-draft/load-draft.server";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";
import { Result } from "@/lib/result";
import { renderLegalDraftPage } from "../render-legal-draft-page";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
}));
vi.mock("@/features/platform-admin/server", () => ({
  requirePlatformAdmin: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/features/platform-admin/ui/platform-admin-shell", () => ({
  PlatformAdminShell: () => null,
}));
vi.mock("@/features/legal/edit-draft/load-draft.server", () => ({
  loadLegalDraft: vi.fn(),
}));
vi.mock("@/features/legal/edit-draft/ui/draft-editor", () => ({
  DraftEditor: () => null,
}));
vi.mock("@/lib/feature-flags/flags", () => ({
  termsAcceptanceEnabled: vi.fn(),
  saasManagementFlag: vi.fn().mockResolvedValue(true),
}));

describe("renderLegalDraftPage", () => {
  beforeEach(() => {
    vi.mocked(loadLegalDraft).mockReset();
    vi.mocked(loadLegalDraft).mockResolvedValue(Result.success({} as never));
  });

  it.each(["terms", "privacy"] as const)(
    "is not found for %s with terms acceptance off",
    async (kind) => {
      // Arrange
      vi.mocked(termsAcceptanceEnabled).mockResolvedValue(false);

      // Act
      const rendering = renderLegalDraftPage(kind);

      // Assert
      await expect(rendering).rejects.toThrow("NOT_FOUND");
      expect(loadLegalDraft).not.toHaveBeenCalled();
    },
  );

  it("reads the draft with terms acceptance on", async () => {
    // Arrange
    vi.mocked(termsAcceptanceEnabled).mockResolvedValue(true);

    // Act
    await renderLegalDraftPage("terms");

    // Assert
    expect(loadLegalDraft).toHaveBeenCalledOnce();
  });
});
