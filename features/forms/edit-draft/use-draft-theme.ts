"use client";

import { useCallback } from "react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { toast } from "@/components/ui/toast";
import { DEFAULT_THEME_ID } from "@/features/themes/manage-theme-editor";
import { Result } from "@/lib/result";
import { saveFormTheme } from "../ui/editor/save-form-theme";
import { useDraftSession } from "./draft-session";

type DesignedTheme = {
  formId: string;
  creator: SurveyCreatorModel | null;
  /** The theme the form has now. */
  themeId?: string;
  /** The theme picked in the designer. */
  currentThemeId?: string;
};

/** The theme is not part of the draft: it is saved on its own, and only when the author asks. */
export function useDraftTheme({
  formId,
  creator,
  themeId,
  currentThemeId,
}: DesignedTheme) {
  const isAutosaved = useDraftSession() !== null;
  const isThemePicked =
    isAutosaved &&
    (currentThemeId ?? DEFAULT_THEME_ID) !== (themeId ?? DEFAULT_THEME_ID);
  const saveTheme = useCallback(async () => {
    const themed = await saveFormTheme({ formId, creator, themeId });
    if (Result.isError(themed)) toast.error(themed.message);
    else if (themed.value)
      toast.success(`Theme set to ${themed.value.themeName}`);
  }, [formId, creator, themeId]);
  return { isThemePicked, saveTheme };
}
