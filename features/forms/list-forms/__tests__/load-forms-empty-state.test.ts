import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorization, Permissions } from "@/features/auth/authorization";
import type { FormsHeaderData } from "@/features/folders/types";
import { Result } from "@/lib/result";
import type { FormsListResult } from "../list-forms.server";
import { loadFormsEmptyState } from "../load-forms-empty-state.server";
import type { RootFormsViewMode } from "../utils";

vi.mock("@/features/auth/authorization", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/auth/authorization")>();
  return { ...actual, authorization: vi.fn() };
});

const folder = { id: "1", name: "HR", slug: "hr", immutable: false };
const listWith = (totalRecords: number) =>
  Result.success({ items: [], totalRecords }) as unknown as FormsListResult;

interface Situation {
  canCreate?: boolean;
  viewMode?: RootFormsViewMode;
  forms?: FormsListResult;
  header?: Partial<FormsHeaderData>;
}

function load({ canCreate = true, viewMode, forms, header }: Situation) {
  vi.mocked(authorization).mockResolvedValue({
    checkPermission: async (permission: string) => ({
      success: canCreate && permission === Permissions.Forms.Create,
    }),
  } as never);
  return loadFormsEmptyState({
    session: null,
    viewMode: viewMode ?? "unassigned",
    formsPromise: Promise.resolve(forms ?? listWith(0)),
    headerDataPromise: Promise.resolve({
      requireFolderForNewForms: false,
      folders: [],
      organizationName: "Acme",
      ...header,
    }),
  });
}

describe("loadFormsEmptyState", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each<RootFormsViewMode>(["unassigned", "all"])(
    "offers the starters to an organization without forms or folders (%s)",
    async (viewMode) => {
      // Act & Assert
      expect(await load({ viewMode })).toEqual({
        kind: "first-form",
        canCreateForms: true,
        organizationName: "Acme",
      });
    },
  );

  it.each<[string, Situation]>([
    ["the person cannot create forms", { canCreate: false }],
    ["a filter is active", { viewMode: "global-search" }],
    ["the page is past the end of the list", { forms: listWith(3) }],
    ["the forms did not load", { forms: Result.error("down") }],
    [
      "there is a folder",
      { header: { folders: [{ ...folder, isActive: true }] } },
    ],
    [
      "the only folder is inactive",
      { header: { folders: [{ ...folder, isActive: false }] } },
    ],
    ["the folders did not load", { header: { folders: undefined } }],
    ["a folder is required", { header: { requireFolderForNewForms: true } }],
  ])("keeps the plain empty state when %s", async (_, situation) => {
    // Act
    const state = await load(situation);

    // Assert
    expect(state).toEqual({
      kind: "unassigned",
      canCreateForms: situation.canCreate ?? true,
    });
  });

  it("keeps the wider view's own text", async () => {
    // Act & Assert
    expect(await load({ viewMode: "all", canCreate: false })).toMatchObject({
      kind: "all",
    });
  });
});
