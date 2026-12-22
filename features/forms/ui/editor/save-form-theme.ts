import type { SurveyCreatorModel } from "survey-creator-core";
import { DEFAULT_THEME_NAME } from "@/features/themes/manage-theme-editor/parse-stored-theme";
import { DEFAULT_THEME_ID } from "@/features/themes/manage-theme-editor";
import type { StoredTheme } from "@/features/themes/types";
import { updateFormThemeAction } from "@/features/themes/update-form-theme";
import { Result } from "@/lib/result";

type AssignedTheme = {
  formId: string;
  creator: SurveyCreatorModel | null;
  /** The theme the form has now. */
  themeId?: string;
};

function isDefault(theme: StoredTheme | undefined) {
  return theme?.themeName?.toLowerCase() === DEFAULT_THEME_NAME;
}

function idOf(theme: StoredTheme | undefined) {
  return isDefault(theme) ? DEFAULT_THEME_ID : theme?.id;
}

/** Assigns the designer's theme to the live form when it differs; returns its name, or `undefined` when nothing changed. */
export async function saveFormTheme({
  formId,
  creator,
  themeId = DEFAULT_THEME_ID,
}: AssignedTheme): Promise<Result<string | undefined>> {
  const theme = creator?.theme as StoredTheme | undefined;
  const newThemeId = idOf(theme) ?? themeId;
  if (newThemeId === themeId) return Result.success(undefined);

  const updated = await updateFormThemeAction({ formId, themeId: newThemeId });
  if (updated === undefined)
    return Result.error("Could not proceed with updating form theme");
  if (Result.isError(updated))
    return Result.error(updated.message || "Failed to update form theme");
  return Result.success(theme?.themeName ?? "Default");
}
