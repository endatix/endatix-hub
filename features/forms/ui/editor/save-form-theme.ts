import type { SurveyCreatorModel } from "survey-creator-core";
import { DEFAULT_THEME_ID } from "@/features/themes/manage-theme-editor";
import type { StoredTheme } from "@/features/themes";
import { updateFormThemeAction } from "@/features/themes/update-form-theme";
import { Result } from "@/lib/result";

const DEFAULT_THEME_NAME = "default";

type AssignedTheme = {
  formId: string;
  creator: SurveyCreatorModel | null;
  /** The theme the form has now. */
  themeId?: string;
};

function isDefault(theme: StoredTheme | undefined) {
  return theme?.themeName?.toLowerCase() === DEFAULT_THEME_NAME;
}

/** Assigns the designer's theme to the form when it differs; returns that theme, or `undefined` when nothing changed. */
export async function saveFormTheme({
  formId,
  creator,
  themeId,
}: AssignedTheme): Promise<Result<StoredTheme | undefined>> {
  const theme = creator?.theme as StoredTheme;
  const newThemeId = isDefault(theme)
    ? DEFAULT_THEME_ID
    : (theme?.id ?? themeId);
  if (newThemeId === (themeId ?? DEFAULT_THEME_ID))
    return Result.success(undefined);

  const updated = await updateFormThemeAction({ formId, themeId: newThemeId });
  if (updated === undefined)
    return Result.error("Could not proceed with updating form theme");
  if (Result.isError(updated))
    return Result.error(updated.message || "Failed to update form theme");
  return Result.success(theme);
}
