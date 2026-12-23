import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorization } from "@/features/auth/authorization";
import { getFormsHeaderDataCached } from "@/features/folders/view-forms-header";
import { getFormsListPromise } from "@/features/forms/list-forms/list-forms.server";
import { loadFormsEmptyState } from "@/features/forms/list-forms/load-forms-empty-state.server";
import FormsPage from "../page";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", () => ({ authorization: vi.fn() }));
vi.mock("@/features/asset-storage/server", () => ({
  AssetStorageProvider: () => null,
}));
vi.mock("@/features/folders/list-folders", () => ({
  FolderNavigationCards: () => null,
}));
vi.mock("@/features/folders/view-forms-header", () => ({
  getFormsHeaderDataCached: vi.fn(),
}));
vi.mock("@/features/forms/form-workspace/form-workspace-flags.server", () => ({
  getFormWorkspaceFlags: vi.fn(),
}));
vi.mock("@/features/forms/list-forms/list-forms.server", () => ({
  getFormsListPromise: vi.fn(),
}));
vi.mock("@/features/forms/list-forms/load-forms-empty-state.server", () => ({
  loadFormsEmptyState: vi.fn(),
}));
vi.mock("@/features/forms/list-forms/ui/forms-list-section", () => ({
  FormsListSection: () => null,
}));
vi.mock("@/features/forms/list-forms/ui/forms-list-toolbar", () => ({
  FormsListToolbar: () => null,
}));
vi.mock("@/features/forms/list-forms/ui/forms-empty-state", () => ({
  FormsEmptyState: () => null,
}));

const requireHubAccess = vi.fn();
const visit = (search?: string) =>
  FormsPage({ searchParams: Promise.resolve({ search }) });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authorization).mockResolvedValue({ requireHubAccess } as never);
  vi.mocked(getFormsHeaderDataCached).mockResolvedValue({
    requireFolderForNewForms: false,
    folders: [],
  });
});

describe("FormsPage", () => {
  it.each([
    [undefined, "unassigned"],
    ["trip", "global-search"],
  ])(
    "with the search %s it decides the empty state for the %s view",
    async (search, viewMode) => {
      // Act
      await visit(search);

      // Assert
      expect(loadFormsEmptyState).toHaveBeenCalledWith(
        expect.objectContaining({ viewMode }),
      );
    },
  );

  it("loads nothing for someone without Hub access", async () => {
    // Arrange
    const redirect = new Error("NEXT_REDIRECT");
    requireHubAccess.mockRejectedValue(redirect);

    // Act & Assert
    await expect(visit()).rejects.toBe(redirect);
    expect(getFormsListPromise).not.toHaveBeenCalled();
  });
});
