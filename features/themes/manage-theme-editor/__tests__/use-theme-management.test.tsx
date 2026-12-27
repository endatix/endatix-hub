import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createThemeAction = vi.fn();
const updateThemeAction = vi.fn();
const getThemeAction = vi.fn();
const listThemesPageAction = vi.fn();

vi.mock("@/features/themes/create-theme", () => ({
  createThemeAction: (...args: unknown[]) => createThemeAction(...args),
}));
vi.mock("@/features/themes/update-theme", () => ({
  updateThemeAction: (...args: unknown[]) => updateThemeAction(...args),
}));
vi.mock("@/features/themes/list-themes", () => ({
  listThemesPageAction: (...args: unknown[]) => listThemesPageAction(...args),
}));
vi.mock("@/features/themes/get-theme", () => ({
  getThemeAction: (...args: unknown[]) => getThemeAction(...args),
}));
vi.mock("@/features/themes/delete-theme", () => ({
  deleteThemeAction: vi.fn(),
}));
vi.mock("@/features/themes/list-forms-for-theme", () => ({
  getFormsForThemeAction: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

import { deleteThemeAction } from "@/features/themes/delete-theme";
import { getFormsForThemeAction } from "@/features/themes/list-forms-for-theme";
import { Result } from "@/lib/result";
import { useThemeManagement, type ThemeSaveOutcome } from "../use-theme-management.hook";

class FakeEvent<TSender, TOptions> {
  handlers: Array<(sender: TSender, options: TOptions) => void> = [];
  add(handler: (sender: TSender, options: TOptions) => void) {
    this.handlers.push(handler);
  }
  remove(handler: (sender: TSender, options: TOptions) => void) {
    this.handlers = this.handlers.filter((h) => h !== handler);
  }
  fire(sender: TSender, options: TOptions) {
    this.handlers.forEach((h) => h(sender, options));
  }
}

/** Minimal Theme Editor property grid: only the lazy `themeName` chooser. */
function makePropertyGridSurvey() {
  const themeNameQuestion = { name: "themeName", choices: [] as unknown[] };
  return {
    getQuestionByName: (name: string) =>
      name === "themeName" ? themeNameQuestion : undefined,
    onChoicesLazyLoad: new FakeEvent<unknown, unknown>(),
  };
}

function makeCreator(theme: Record<string, unknown>) {
  const propertyGridSurvey = makePropertyGridSurvey();
  const addTheme = vi.fn();
  const themeEditor = {
    advancedModeEnabled: false,
    _availableThemes: [] as string[],
    get availableThemes() {
      return this._availableThemes;
    },
    set availableThemes(value: string[]) {
      this._availableThemes = value;
      themeEditor.onThemePropertyChanged.fire(null, {});
    },
    addTheme,
    removeTheme: vi.fn(),
    onAvailableThemesChanged: vi.fn(),
    propertyGrid: { survey: propertyGridSurvey },
    activate() {
      themeEditor.onThemePropertyChanged.fire(null, {});
    },
    // v3 loads the file, calls themeModel.setTheme (which raises onThemeSelected)
    // and only then invokes the callback.
    importFromFile(file: unknown, callback?: (theme: unknown) => void) {
      themeEditor.onThemeSelected.fire(null, {
        theme: { themeName: "default" },
      });
      callback?.({ themeName: "imported" });
    },
    onThemeSelected: new FakeEvent<unknown, { theme: unknown }>(),
    onThemePropertyChanged: new FakeEvent<unknown, unknown>(),
    themeModel: {
      toJSON: () => ({ ...theme }),
      setTheme: vi.fn(),
    },
  };
  return {
    theme,
    propertyGridSurvey,
    activeTab: "designer",
    hasPendingThemeChanges: false,
    preferredColorPalette: "light",
    toolbar: { actions: [] as Array<{ id: string }> },
    onPropertyEditorUpdateTitleActions: new FakeEvent<unknown, unknown>(),
    onActiveTabChanged: new FakeEvent<unknown, { tabName?: string }>(),
    themeEditor,
    addTheme,
  };
}

function renderThemeManagement(
  theme: Record<string, unknown>,
  extras?: { activeTab?: string },
) {
  const creator = makeCreator(theme);
  creator.activeTab = extras?.activeTab ?? "designer";
  const view = renderHook(() =>
    useThemeManagement({
      formId: "form-1",
      // The hook only touches the subset of the Creator modelled above.
      creator: creator as never,
      themeId: theme.id as string | undefined,
    }),
  );
  return { creator, view };
}

beforeEach(() => {
  getThemeAction.mockResolvedValue(Result.error("not found"));
  listThemesPageAction.mockResolvedValue(
    Result.success({
      items: [],
      page: 1,
      pageSize: 25,
      totalRecords: 0,
      totalPages: 0,
      hasNextPage: false,
    }),
  );
});

describe("useThemeManagement dirty tracking", () => {
  it("starts clean and saves nothing when the theme was not edited", async () => {
    const { view } = renderThemeManagement({ id: "t1", themeName: "Acme" });

    expect(view.result.current.isThemeDirty).toBe(false);

    await act(async () => {
      expect(await view.result.current.saveThemeHandler()).toBe("unchanged");
    });

    expect(view.result.current.themeSaveRequest).toBeNull();
    expect(updateThemeAction).not.toHaveBeenCalled();
    expect(createThemeAction).not.toHaveBeenCalled();
  });

  it("marks the theme dirty when a theme property changes", async () => {
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    act(() => {
      creator.themeEditor.onThemePropertyChanged.fire(null, {});
    });

    expect(view.result.current.isThemeDirty).toBe(true);
  });

  it("stays clean when Theme Editor hydrates on activate", async () => {
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    act(() => {
      creator.themeEditor.activate();
    });

    expect(view.result.current.isThemeDirty).toBe(false);
    expect(creator.hasPendingThemeChanges).toBe(false);
  });

  it("stays clean when the Themes tab reapplies chooser choices", async () => {
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    act(() => {
      creator.onActiveTabChanged.fire(null, { tabName: "theme" });
    });

    expect(view.result.current.isThemeDirty).toBe(false);
  });

  it("keeps pending theme changes when the user reopens the Themes tab mid-edit", async () => {
    // Arrange
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    // Act
    act(() => {
      creator.hasPendingThemeChanges = true;
      creator.themeEditor.onThemePropertyChanged.fire(null, {});
    });
    act(() => {
      creator.onActiveTabChanged.fire(null, { tabName: "theme" });
    });

    // Assert
    expect(view.result.current.isThemeDirty).toBe(true);
    expect(creator.hasPendingThemeChanges).toBe(true);
  });

  it("keeps the theme dirty across the syncTheme that follows every edit", async () => {
    // v3 assigns creator.theme on each property change. That must not look like a
    // theme switch, or the Save button would stop offering to save the edits.
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    act(() => {
      creator.themeEditor.onThemePropertyChanged.fire(null, {});
      creator.theme = { id: "t1", themeName: "Acme" };
    });

    expect(view.result.current.isThemeDirty).toBe(true);
  });

  it("stays dirty after importing a theme file", async () => {
    // The import raises onThemeSelected, which otherwise reads as "switched theme,
    // discard the edits" and would leave Save with nothing to offer.
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    act(() => {
      creator.themeEditor.importFromFile(new Blob(["{}"]), undefined);
    });

    expect(view.result.current.isThemeDirty).toBe(true);
  });

  it("drops the dirty flag when the user switches to another theme", async () => {
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    act(() => {
      creator.themeEditor.onThemePropertyChanged.fire(null, {});
    });
    expect(view.result.current.isThemeDirty).toBe(true);

    act(() => {
      creator.themeEditor.onThemeSelected.fire(null, {
        theme: { id: "t2", themeName: "Other" },
      });
    });

    expect(view.result.current.isThemeDirty).toBe(false);
  });

  it("pages the chooser when ?tab=theme activated the plugin before this hook", async () => {
    // useCreatorTabUrl runs first, so activate() and onActiveTabChanged have
    // already fired by the time the hook wires itself up.
    const { creator } = renderThemeManagement(
      { id: "t1", themeName: "Acme" },
      { activeTab: "theme" },
    );

    expect(creator.propertyGridSurvey.onChoicesLazyLoad.handlers).toHaveLength(
      1,
    );
  });

  it("applies the assigned theme into the open Theme tab on a ?tab=theme deep link", async () => {
    // Creator.applyTheme skips the Theme tab plugin while that tab is active, so
    // the theme the fetch resolves to has to be pushed into the editor by hand.
    getThemeAction.mockResolvedValue(
      Result.success({
        id: "t1",
        name: "Acme",
        jsonData: '{"themeName":"Acme"}',
      }),
    );
    const { creator, view } = renderThemeManagement(
      { id: "t1", themeName: "Acme" },
      { activeTab: "theme" },
    );

    await waitFor(() =>
      expect(creator.themeEditor.themeModel.setTheme).toHaveBeenCalledWith(
        expect.objectContaining({ id: "t1", themeName: "Acme" }),
      ),
    );
    expect(creator.hasPendingThemeChanges).toBe(false);
    expect(view.result.current.isThemeDirty).toBe(false);
  });

  it("keeps pending theme changes when assigned-theme hydration races with edits", async () => {
    let resolveGet: (value: unknown) => void = () => {};
    getThemeAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveGet = resolve;
        }),
    );
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    act(() => {
      creator.themeEditor.onThemePropertyChanged.fire(null, {});
      creator.hasPendingThemeChanges = true;
    });
    expect(view.result.current.isThemeDirty).toBe(true);

    await act(async () => {
      resolveGet(
        Result.success({
          id: "t1",
          name: "Acme",
          jsonData: '{"themeName":"Acme"}',
        }),
      );
    });

    expect(view.result.current.isThemeDirty).toBe(true);
    expect(creator.hasPendingThemeChanges).toBe(true);
  });

  it("leaves the Theme tab alone when it is not the active tab", async () => {
    getThemeAction.mockResolvedValue(
      Result.success({
        id: "t1",
        name: "Acme",
        jsonData: '{"themeName":"Acme"}',
      }),
    );
    const { creator } = renderThemeManagement({ id: "t1", themeName: "Acme" });

    await waitFor(() =>
      expect(creator.addTheme).toHaveBeenCalled(),
    );
    expect(creator.themeEditor.themeModel.setTheme).not.toHaveBeenCalled();
  });

  it("keeps the edits in progress when a catalog page re-registers the assigned theme", async () => {
    // Paging the chooser must only make themes selectable. Re-applying the
    // assigned one would silently roll back the edits the user is making.
    const assigned = {
      id: "t1",
      name: "Acme",
      jsonData: '{"themeName":"Acme"}',
    };
    getThemeAction.mockResolvedValue(Result.success(assigned));
    listThemesPageAction.mockResolvedValue(
      Result.success({
        items: [assigned],
        page: 1,
        pageSize: 25,
        totalRecords: 1,
        totalPages: 1,
        hasNextPage: false,
      }),
    );
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });
    await waitFor(() =>
      expect(creator.addTheme).toHaveBeenCalled(),
    );

    act(() => {
      creator.onActiveTabChanged.fire(null, { tabName: "theme" });
      creator.themeEditor.onThemePropertyChanged.fire(null, {});
    });
    const edited = { id: "t1", themeName: "Acme", edited: true };
    creator.theme = edited;

    await act(async () => {
      creator.propertyGridSurvey.onChoicesLazyLoad.fire(null, {
        question: { name: "themeName" },
        skip: 0,
        take: 25,
        setItems: vi.fn(),
      });
    });

    expect(creator.addTheme).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t1", themeName: "Acme" }),
    );
    expect(creator.theme).toBe(edited);
    expect(view.result.current.isThemeDirty).toBe(true);
  });
});

describe("useThemeManagement save flow", () => {
  it("asks the user, then overwrites the current theme", async () => {
    updateThemeAction.mockResolvedValue({ value: { name: "Acme" } });
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    act(() => {
      creator.themeEditor.onThemePropertyChanged.fire(null, {});
    });

    let saved!: Promise<ThemeSaveOutcome>;
    act(() => {
      saved = view.result.current.saveThemeHandler();
    });

    await waitFor(() =>
      expect(view.result.current.themeSaveRequest).not.toBeNull(),
    );
    const request = view.result.current.themeSaveRequest!;
    expect(request.themeName).toBe("Acme");
    expect(request.isDefaultTheme).toBe(false);

    await act(async () => {
      request.resolve({ action: "overwrite" });
      expect(await saved).toBe("saved");
    });

    expect(updateThemeAction).toHaveBeenCalledTimes(1);
    expect(createThemeAction).not.toHaveBeenCalled();
    expect(view.result.current.isThemeDirty).toBe(false);
    expect(view.result.current.themeSaveRequest).toBeNull();
  });

  it("flags the reserved Default theme so it can only be saved as new", async () => {
    createThemeAction.mockResolvedValue({
      value: {
        id: "t9",
        name: "Midnight",
        jsonData: '{"themeName":"Midnight"}',
      },
    });
    const { creator, view } = renderThemeManagement({ themeName: "default" });

    act(() => {
      creator.themeEditor.onThemePropertyChanged.fire(null, {});
    });

    let saved!: Promise<ThemeSaveOutcome>;
    act(() => {
      saved = view.result.current.saveThemeHandler();
    });

    await waitFor(() =>
      expect(view.result.current.themeSaveRequest).not.toBeNull(),
    );
    expect(view.result.current.themeSaveRequest!.isDefaultTheme).toBe(true);

    await act(async () => {
      view.result.current.themeSaveRequest!.resolve({
        action: "save-as-new",
        name: "Midnight",
      });
      expect(await saved).toBe("saved");
    });

    expect(createThemeAction).toHaveBeenCalledTimes(1);
    expect(updateThemeAction).not.toHaveBeenCalled();
    expect(view.result.current.currentThemeId).toBe("t9");
    expect(view.result.current.isThemeDirty).toBe(false);
  });

  it.each([
    ["create", "an error", createThemeAction, "error"],
    ["create", "no answer", createThemeAction, "nothing"],
    ["create", "a lost request", createThemeAction, "throws"],
    ["update", "an error", updateThemeAction, "error"],
    ["update", "no answer", updateThemeAction, "nothing"],
    ["update", "a lost request", updateThemeAction, "throws"],
  ])(
    "says so when the %s ends with %s, and keeps the edits",
    async (kind, _, action, answer) => {
      // Arrange
      if (answer === "throws")
        action.mockRejectedValueOnce(new Error("fetch failed"));
      else
        action.mockResolvedValueOnce(
          answer === "error" ? Result.error("No.") : undefined,
        );
      const { creator, view } = renderThemeManagement({
        id: "t1",
        themeName: "Acme",
      });
      act(() => {
        creator.themeEditor.onThemePropertyChanged.fire(null, {});
      });
      let saved!: Promise<ThemeSaveOutcome>;
      act(() => {
        saved = view.result.current.saveThemeHandler();
      });
      await waitFor(() =>
        expect(view.result.current.themeSaveRequest).not.toBeNull(),
      );

      // Act
      await act(async () => {
        view.result.current.themeSaveRequest!.resolve(
          kind === "create"
            ? { action: "save-as-new", name: "Midnight" }
            : { action: "overwrite" },
        );
        expect(await saved).toBe("failed");
      });

      // Assert
      expect(view.result.current.isThemeDirty).toBe(true);
      expect(view.result.current.currentThemeId).toBe("t1");
    },
  );

  it("persists nothing when the user discards the theme changes", async () => {
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    act(() => {
      creator.themeEditor.onThemePropertyChanged.fire(null, {});
    });

    let saved!: Promise<ThemeSaveOutcome>;
    act(() => {
      saved = view.result.current.saveThemeHandler();
    });

    await waitFor(() =>
      expect(view.result.current.themeSaveRequest).not.toBeNull(),
    );
    await act(async () => {
      view.result.current.themeSaveRequest!.resolve({ action: "skip" });
      expect(await saved).toBe("unchanged");
    });

    expect(createThemeAction).not.toHaveBeenCalled();
    expect(updateThemeAction).not.toHaveBeenCalled();
    // Still dirty: the edits were kept in the editor, just not persisted.
    expect(view.result.current.isThemeDirty).toBe(true);
  });
});

describe("useThemeManagement delete", () => {
  it("clears the theme id and marks the form dirty so Save persists Default", async () => {
    vi.mocked(getFormsForThemeAction).mockResolvedValue(Result.success([]));
    vi.mocked(deleteThemeAction).mockResolvedValue(Result.success("t1"));
    const { creator, view } = renderThemeManagement({
      id: "t1",
      themeName: "Acme",
    });

    const titleActions: unknown[] = [];
    act(() => {
      creator.onPropertyEditorUpdateTitleActions.fire(null, {
        property: { name: "themeName" },
        titleActions,
      });
    });
    const deleteAction = titleActions[0] as { action: () => Promise<void> };

    await act(async () => {
      await deleteAction.action();
    });
    await waitFor(() =>
      expect(view.result.current.themeDeleteRequest).not.toBeNull(),
    );

    await act(async () => {
      await view.result.current.themeDeleteRequest!.onConfirm();
    });

    expect(creator.themeEditor.removeTheme).toHaveBeenCalled();
    expect(view.result.current.currentThemeId).toBeUndefined();
  });
});
