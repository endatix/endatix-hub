import "server-only";
import type { Session } from "next-auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import type { FormsHeaderData } from "@/features/folders/types";
import { Result } from "@/lib/result";
import type { FormsListResult } from "./list-forms.server";
import type { RootFormsViewMode } from "./utils";

export interface FormsEmptyStateModel {
  /** `first-form` offers the starters; the others are the plain empty states. */
  kind: "first-form" | "all" | "unassigned";
  canCreateForms: boolean;
  organizationName?: string;
}

interface FormsEmptyStateSources {
  session: Session | null;
  viewMode: RootFormsViewMode;
  formsPromise: Promise<FormsListResult>;
  headerDataPromise: Promise<FormsHeaderData>;
}

/** Decides what `/forms` shows when its list is empty. */
export async function loadFormsEmptyState({
  session,
  viewMode,
  formsPromise,
  headerDataPromise,
}: FormsEmptyStateSources): Promise<FormsEmptyStateModel> {
  const { checkPermission } = await authorization(session);
  const [createPermission, forms, headerData] = await Promise.all([
    checkPermission(Permissions.Forms.Create),
    formsPromise,
    headerDataPromise,
  ]);
  const canCreateForms = createPermission.success;
  const startsFirstForm =
    canCreateForms &&
    viewMode !== "global-search" &&
    hasNoFormsOrFolders(forms, headerData) &&
    // A required folder cannot be picked while there is none.
    !headerData.requireFolderForNewForms;

  if (startsFirstForm) {
    const { organizationName } = headerData;
    return { kind: "first-form", canCreateForms, organizationName };
  }
  return { kind: viewMode === "all" ? "all" : "unassigned", canCreateForms };
}

/** False when either request failed. The total also covers a page past the end of a list. */
function hasNoFormsOrFolders(
  forms: FormsListResult,
  { folders }: FormsHeaderData,
): boolean {
  return (
    Result.isSuccess(forms) &&
    forms.value.totalRecords === 0 &&
    folders?.length === 0
  );
}
