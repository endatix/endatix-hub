import { toast } from "@/components/ui/toast";
import { createThemeAction } from "@/features/themes/create-theme";
import { deleteThemeAction } from "@/features/themes/delete-theme";
import { getThemeAction } from "@/features/themes/get-theme";
import { getFormsForThemeAction } from "@/features/themes/list-forms-for-theme";
import { updateThemeAction } from "@/features/themes/update-theme";
import { StoredTheme } from "@/features/themes/types";
import type { ThemeDeleteRequest } from "./ui/theme-delete-dialog";
import type {
  ThemeSaveDecision,
  ThemeSaveRequest,
} from "./ui/theme-save-dialog";
import { Result, toActionFailure } from "@/lib/result";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Action, ITheme } from "survey-core";
import { SURVEY_CREATOR_BUILT_IN_TAB } from "@/lib/survey-js";
import { registerThemes, sanitizeSurveyTheme } from "@/lib/themes/survey-theme";
import { DefaultLight } from "survey-core/themes";
import { ThemeTabPlugin } from "survey-creator-core";
import { SurveyCreator } from "survey-creator-react";
import { bindThemeCatalogLazyChoices } from "./bind-theme-catalog-lazy-choices";
import { DEFAULT_THEME_NAME, parseStoredTheme } from "./parse-stored-theme";

registerThemes();

/** Sentinel the form uses to mean "no tenant theme assigned". */
export const DEFAULT_THEME_ID = "0";

async function loadAssignedTheme(
  themeId: string | undefined,
): Promise<StoredTheme | null> {
  if (!themeId || themeId === DEFAULT_THEME_ID) {
    return null;
  }

  const result = await getThemeAction(themeId);
  if (result === undefined || Result.isError(result)) {
    toast.error("Could not load the form theme");
    return null;
  }

  const parsed = parseStoredTheme(result.value);
  if (!parsed) {
    toast.error("Could not load the form theme");
  }
  return parsed;
}

/** A request that never got an answer is a failure like any other: the survey is still saved. */
const lostRequest = toActionFailure<{
  id: string;
  name: string;
  jsonData: string;
}>("Something went wrong. Try again.");

/** Returns the created theme, or null once the failure has been surfaced. */
async function createTheme(theme: StoredTheme): Promise<StoredTheme | null> {
  const result = await createThemeAction(theme).catch(lostRequest);
  if (result === undefined || Result.isError(result)) {
    toast.error(
      `Failed to create theme: ${result?.message ?? "unknown error"}`,
    );
    return null;
  }

  const created = result.value;
  toast.success(`Theme "${created.name}" created successfully`);
  return sanitizeSurveyTheme({
    ...JSON.parse(created.jsonData),
    name: created.name,
    id: created.id,
    themeName: created.name,
  });
}

async function updateTheme(theme: StoredTheme): Promise<boolean> {
  const result = await updateThemeAction({
    themeId: theme.id,
    theme,
  }).catch(lostRequest);
  if (result === undefined || Result.isError(result)) {
    toast.error(
      `Failed to update theme: ${result?.message ?? "unknown error"}`,
    );
    return false;
  }

  toast.success(`Theme "${result.value.name}" updated successfully`);
  return true;
}

interface UseThemeManagementProps {
  formId: string;
  creator?: SurveyCreator | null;
  themeId?: string;
}

export const useThemeManagement = ({
  formId,
  creator,
  themeId,
}: UseThemeManagementProps) => {
  const [isThemeDirty, setIsThemeDirty] = useState(false);
  const [currentThemeId, setCurrentThemeId] = useState<string | undefined>(
    themeId,
  );
  const [themeSaveRequest, setThemeSaveRequest] =
    useState<ThemeSaveRequest | null>(null);
  const [themeDeleteRequest, setThemeDeleteRequest] =
    useState<ThemeDeleteRequest | null>(null);
  const themeManagementInitializedRef = useRef(false);
  const isHydratingThemeTabRef = useRef(false);
  const isThemeDirtyRef = useRef(false);
  const currentThemeIdRef = useRef<string | undefined>(themeId);

  useEffect(() => {
    currentThemeIdRef.current = currentThemeId;
  }, [currentThemeId]);

  useEffect(() => {
    isThemeDirtyRef.current = isThemeDirty;
  }, [isThemeDirty]);

  /** Makes a theme selectable in the chooser. Never touches the applied theme. */
  const registerTheme = useCallback(
    (theme: StoredTheme) => {
      try {
        creator!.themeEditor.addTheme(theme);
      } catch (error) {
        // v3's onAvailableThemesChanged always calls propertyGrid.survey.runExpressions().
        // Before the Themes tab activates that survey can be missing; Themes[] is still
        // updated and activate() refreshes the choices.
        console.error(
          "addTheme failed (retried on Themes tab activate)",
          error,
        );
      }
    },
    [creator],
  );

  /** Registers a theme and applies it when it is the one assigned to the form. */
  const addCustomTheme = useCallback(
    (theme: StoredTheme) => {
      const safeTheme = sanitizeSurveyTheme(theme);
      registerTheme(safeTheme);

      if (safeTheme.id === currentThemeIdRef.current) {
        creator!.theme = safeTheme;
        if (!isThemeDirtyRef.current) {
          creator!.hasPendingThemeChanges = false;
        }
      }
    },
    [creator, registerTheme],
  );

  /**
   * Persists the current theme when it is dirty. Resolves once the user has chosen,
   * so the caller can always save the form JSON afterwards: to `false` only when the
   * theme could not be created or updated, so the caller must not make it live.
   */
  const saveThemeHandler = useCallback(async (): Promise<boolean> => {
    const themeModel = creator?.themeEditor?.themeModel;
    if (!isThemeDirty || !themeModel) {
      return true;
    }

    const currentTheme = creator?.theme as StoredTheme | undefined;
    const theme = sanitizeSurveyTheme({
      ...currentTheme,
      ...themeModel.toJSON(),
      id: currentTheme?.id ?? currentThemeId,
    } as StoredTheme);

    const themeName = theme.themeName ?? DEFAULT_THEME_NAME;
    const isDefaultTheme = themeName.toLowerCase() === DEFAULT_THEME_NAME;

    const decision = await new Promise<ThemeSaveDecision>((resolve) => {
      setThemeSaveRequest({ themeName, isDefaultTheme, resolve });
    });
    setThemeSaveRequest(null);

    if (decision.action === "skip") {
      return true;
    }

    // A failure is already surfaced by the helper; leave the theme dirty and let
    // the caller carry on saving the form JSON from the same click.
    if (decision.action === "save-as-new") {
      const created = await createTheme({
        ...theme,
        themeName: decision.name,
        name: decision.name,
      });
      if (!created) {
        return false;
      }

      setCurrentThemeId(created.id);
      addCustomTheme(created);
      creator!.themeEditor.themeModel.setTheme(created);
    } else if (!(await updateTheme({ ...theme, name: themeName }))) {
      return false;
    }

    setIsThemeDirty(false);
    return true;
  }, [creator, isThemeDirty, currentThemeId, addCustomTheme]);

  const deleteThemeHandler = useCallback(async () => {
    const theme = creator?.theme as StoredTheme | undefined;
    if (!creator || !theme?.id) {
      return;
    }

    const formsResult = await getFormsForThemeAction(theme.id);
    if (formsResult === undefined || Result.isError(formsResult)) {
      toast.error(formsResult?.message || "Failed to fetch forms for theme");
      return;
    }

    setThemeDeleteRequest({
      themeName: theme.themeName ?? DEFAULT_THEME_NAME,
      formsInUse: formsResult.value.filter((form) => form.id !== formId),
      onConfirm: async () => {
        const result = await deleteThemeAction(theme.id);
        if (result === undefined || Result.isError(result)) {
          toast.error(result?.message || "Failed to delete theme");
          return;
        }

        creator.themeEditor.removeTheme(theme, true);
        creator.theme = { themeName: DEFAULT_THEME_NAME };
        setCurrentThemeId(undefined);
        setIsThemeDirty(false);
        toast.success("Theme deleted successfully");
      },
    });
  }, [creator, formId]);

  const deleteThemeActionBtn = useMemo(
    () =>
      new Action({
        id: "svd-delete-custom-theme",
        title: "Delete theme",
        action: deleteThemeHandler,
        iconName: "icon-delete",
        showTitle: false,
        enabledIf: () => creator?.theme?.themeName !== DEFAULT_THEME_NAME,
      }),
    [deleteThemeHandler, creator],
  );

  const handleThemeChanged = useCallback(
    (sender: ThemeTabPlugin, options: { theme: ITheme }) => {
      const selectedTheme = options.theme as StoredTheme;
      const isDefaultTheme =
        selectedTheme?.themeName?.toLowerCase() === DEFAULT_THEME_NAME;
      const selectedThemeId = isDefaultTheme ? undefined : selectedTheme?.id;

      if (!isDefaultTheme && !selectedThemeId) {
        return;
      }

      // Switching themes discards the edits made to the previous one.
      setIsThemeDirty(false);
      setCurrentThemeId(selectedThemeId);
    },
    [],
  );

  const handleThemePropertyChanged = useCallback(() => {
    if (isHydratingThemeTabRef.current) {
      return;
    }
    setIsThemeDirty(true);
  }, []);

  useEffect(() => {
    if (!creator || themeManagementInitializedRef.current) {
      return;
    }

    const resetThemeActionIndex = creator.toolbar.actions.findIndex(
      (action) => action.id === "svc-reset-theme",
    );
    if (resetThemeActionIndex !== -1) {
      creator.toolbar.actions.splice(resetThemeActionIndex, 1);
    }

    const themeTabPlugin = creator.themeEditor;
    themeTabPlugin.onThemeSelected.add(handleThemeChanged);
    themeTabPlugin.onThemePropertyChanged.add(handleThemePropertyChanged);

    // Paged catalog themes only become selectable - re-applying the assigned one
    // here would silently discard the edits in progress on the Themes tab.
    const registerCatalogThemes = (themes: StoredTheme[]) => {
      for (const theme of themes) {
        registerTheme(sanitizeSurveyTheme(theme));
      }
    };

    // Binding supersedes the previous one, so only the latest unbind matters.
    let unbindLazyChoices = () => {};
    const bindLazyChoices = () => {
      unbindLazyChoices = bindThemeCatalogLazyChoices(
        themeTabPlugin,
        registerCatalogThemes,
      );
    };

    const hydrateThemeTab = (hydrate: () => void) => {
      isHydratingThemeTabRef.current = true;
      try {
        hydrate();
      } finally {
        isHydratingThemeTabRef.current = false;
        if (!isThemeDirtyRef.current) {
          creator.hasPendingThemeChanges = false;
        }
      }
    };

    const pluginActivate = themeTabPlugin.activate;
    themeTabPlugin.activate = () =>
      hydrateThemeTab(() => {
        pluginActivate.call(themeTabPlugin);
        bindLazyChoices();
      });

    // Import uses setTheme → onThemeSelected, which would clear dirty. Mark dirty after.
    const importFromFile = themeTabPlugin.importFromFile;
    themeTabPlugin.importFromFile = (file, callback) =>
      importFromFile.call(themeTabPlugin, file, (theme: ITheme) => {
        setIsThemeDirty(true);
        callback?.(theme);
      });

    const onActiveTabChanged = (_: unknown, options: { tabName?: string }) => {
      if (options.tabName === SURVEY_CREATOR_BUILT_IN_TAB.theme) {
        hydrateThemeTab(bindLazyChoices);
      }
    };
    creator.onActiveTabChanged.add(onActiveTabChanged);

    // `?tab=theme` activates the plugin from useCreatorTabUrl, whose effect runs
    // before this one - neither the wrapped activate nor onActiveTabChanged will
    // fire again, so bind against the property grid that is already up.
    if (creator.activeTab === SURVEY_CREATOR_BUILT_IN_TAB.theme) {
      hydrateThemeTab(bindLazyChoices);
    }

    loadAssignedTheme(currentThemeIdRef.current)
      .then((assignedTheme) => {
        if (!assignedTheme) {
          creator.theme = sanitizeSurveyTheme(DefaultLight);
          creator.hasPendingThemeChanges = false;
          return;
        }

        hydrateThemeTab(() => {
          addCustomTheme(assignedTheme);
          // `creator.theme =` is a no-op for the Theme tab while it is active,
          // and a `?tab=theme` deep link opened it before this fetch resolved.
          if (creator.activeTab === SURVEY_CREATOR_BUILT_IN_TAB.theme) {
            themeTabPlugin.themeModel.setTheme(creator.theme);
          }
        });
      })
      .catch((error) => console.error("Error: ", error));

    themeManagementInitializedRef.current = true;

    return () => {
      unbindLazyChoices();
      themeTabPlugin.activate = pluginActivate;
      themeTabPlugin.importFromFile = importFromFile;
      creator.onActiveTabChanged.remove(onActiveTabChanged);
      creator.themeEditor.onThemeSelected.remove(handleThemeChanged);
      creator.themeEditor.onThemePropertyChanged.remove(
        handleThemePropertyChanged,
      );
      themeManagementInitializedRef.current = false;
    };
  }, [
    creator,
    addCustomTheme,
    registerTheme,
    handleThemeChanged,
    handleThemePropertyChanged,
  ]);

  useEffect(() => {
    if (!creator) {
      return;
    }

    const onPropertyEditorUpdateTitleActions = (
      _: unknown,
      options: {
        property?: { name?: string };
        titleActions: unknown[];
      },
    ) => {
      if (options.property?.name !== "themeName") {
        return;
      }
      const exists = options.titleActions.some(
        (action: unknown) =>
          (action as { id: string })?.id === "svd-delete-custom-theme",
      );
      if (!exists) {
        options.titleActions.push(deleteThemeActionBtn);
      }
    };
    creator.onPropertyEditorUpdateTitleActions.add(
      onPropertyEditorUpdateTitleActions,
    );

    return () => {
      creator.onPropertyEditorUpdateTitleActions.remove(
        onPropertyEditorUpdateTitleActions,
      );
    };
  }, [creator, deleteThemeActionBtn]);

  return {
    currentThemeId,
    isThemeDirty,
    themeSaveRequest,
    themeDeleteRequest,
    closeThemeDeleteRequest: () => setThemeDeleteRequest(null),
    saveThemeHandler,
  };
};
