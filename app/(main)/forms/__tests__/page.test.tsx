import { act, render, screen } from "@testing-library/react";
import { Suspense, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorization } from "@/features/auth/authorization";
import { getFormsHeaderDataCached } from "@/features/folders/view-forms-header";
import { getFormsListPromise } from "@/features/forms/list-forms/list-forms.server";
import { loadFormsEmptyState } from "@/features/forms/list-forms/load-forms-empty-state.server";
import FormsPage from "../page";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", () => ({
  authorization: vi.fn(),
  Permissions: { Forms: { Publish: "forms.publish" } },
}));
vi.mock("@/features/asset-storage/server", () => ({
  AssetStorageProvider: ({ children }: { children: ReactNode }) => children,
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
  listsPublishStates: vi.fn(),
}));
vi.mock("@/features/forms/list-forms/load-forms-empty-state.server", () => ({
  loadFormsEmptyState: vi.fn(),
}));
vi.mock("@/features/forms/list-forms/ui/forms-list-section", () => ({
  FormsListSection: ({
    emptyState,
    folderContextById,
  }: {
    emptyState: ReactNode;
    folderContextById?: ReadonlyMap<string, unknown>;
  }) => (
    <>
      {emptyState}
      <p>Folders: {folderContextById?.size ?? "unknown"}</p>
    </>
  ),
}));
vi.mock("@/features/forms/list-forms/ui/forms-list-toolbar", () => ({
  FormsListToolbar: () => null,
}));
vi.mock("@/features/forms/list-forms/ui/forms-empty-state", () => ({
  FormsEmptyState: ({ kind }: { kind: string }) => <p>Empty: {kind}</p>,
}));

vi.mock("@/components/table", () => ({
  PagedListFrame: ({ children }: { children: ReactNode }) => children,
  PagedListUrlProvider: ({ children }: { children: ReactNode }) => children,
}));

const requireHubAccess = vi.fn();
const checkPermission = vi.fn();
const visit = (search?: string) =>
  FormsPage({ searchParams: Promise.resolve({ search }) });

beforeEach(() => {
  vi.resetAllMocks();
  checkPermission.mockResolvedValue({ success: true });
  vi.mocked(authorization).mockResolvedValue({
    requireHubAccess,
    checkPermission,
  } as never);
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

  it("hands the decided empty state to the list", async () => {
    // Arrange
    vi.mocked(loadFormsEmptyState).mockResolvedValue({
      kind: "first-form",
      canCreateForms: true,
    });

    // Act
    const page = await visit();
    await act(async () => {
      render(<Suspense>{page}</Suspense>);
    });

    // Assert
    expect(await screen.findByText("Empty: first-form")).toBeTruthy();
  });

  it("tells the list that the folders could not be read, not that there are none", async () => {
    // Arrange
    vi.mocked(getFormsHeaderDataCached).mockResolvedValue({
      requireFolderForNewForms: false,
      folders: undefined,
    });
    vi.mocked(loadFormsEmptyState).mockResolvedValue({
      kind: "first-form",
      canCreateForms: true,
    });

    // Act
    const page = await visit();
    await act(async () => {
      render(<Suspense>{page}</Suspense>);
    });

    // Assert
    expect(await screen.findByText("Folders: unknown")).toBeTruthy();
  });

  it("loads nothing for someone without Hub access", async () => {
    // Arrange
    const redirect = new Error("NEXT_REDIRECT");
    requireHubAccess.mockRejectedValue(redirect);

    // Act & Assert
    await expect(visit()).rejects.toBe(redirect);
    expect(getFormsListPromise).not.toHaveBeenCalled();
  });
});
