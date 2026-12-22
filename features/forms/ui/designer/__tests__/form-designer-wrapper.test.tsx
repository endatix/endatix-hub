import { webcrypto } from "node:crypto";
import { performance as nodePerformance } from "node:perf_hooks";
import {
  act,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateFormDefinitionJsonAction } from "@/features/forms/application/actions/update-form-definition-json.action";
import { saveDraftAction } from "@/features/forms/edit-draft/save-draft.action";
import { useFormAssistant } from "@/features/forms/use-cases/design-form/form-assistant.context";
import { useThemeManagement } from "@/features/themes/manage-theme-editor";
import { updateFormThemeAction } from "@/features/themes/update-form-theme";
import { Result } from "@/lib/result";
import { openDraftStore } from "@/lib/survey-features/draft-autosave/idb-draft-store";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
// The designer imports the editor on demand; loading it here keeps that out of the first test.
import "@/features/forms/ui/editor/form-editor";
import FormDesignerWrapper from "../form-designer-wrapper";

const mounted = vi.hoisted(() => ({ creator: undefined as unknown }));
const push = vi.hoisted(() => vi.fn());

const searchParams = vi.hoisted(() => new URLSearchParams());

vi.mock("next/navigation", () => ({
  usePathname: () => "/forms/42/design",
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => searchParams,
}));
vi.mock("survey-creator-react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("survey-creator-react")>()),
  SurveyCreatorComponent: ({ creator }: { creator: unknown }) => {
    mounted.creator = creator;
    return <p>Canvas</p>;
  },
}));
vi.mock(
  "@/features/forms/application/actions/update-form-definition-json.action",
  () => ({
    updateFormDefinitionJsonAction: vi.fn(),
  }),
);
vi.mock("@/features/forms/application/actions/update-form-name.action", () => ({
  updateFormNameAction: vi.fn(),
}));
vi.mock(
  "@/features/forms/application/actions/create-custom-question.action",
  () => ({
    createCustomQuestionAction: vi.fn(),
  }),
);
vi.mock("@/features/forms/edit-draft/save-draft.action", () => ({
  saveDraftAction: vi.fn(),
}));
vi.mock("@/features/forms/edit-draft/read-draft-head.action", () => ({
  readDraftHeadAction: vi.fn(),
}));
vi.mock("@/lib/survey-features/draft-autosave/idb-draft-store", () => ({
  openDraftStore: vi.fn(),
}));
vi.mock("@/features/themes/update-form-theme", () => ({
  updateFormThemeAction: vi.fn(),
}));
vi.mock("@/features/themes/manage-theme-editor", () => ({
  DEFAULT_THEME_ID: "0",
  ThemeDeleteDialog: () => null,
  ThemeSaveDialog: () => null,
  useThemeManagement: vi.fn(),
}));
vi.mock(
  "@/features/forms/use-cases/design-form/form-assistant.context",
  () => ({ useFormAssistant: vi.fn() }),
);
vi.mock(
  "@/features/forms/use-cases/design-form/ui/assistant-folder-select",
  () => ({
    AssistantFolderSelect: () => null,
  }),
);
vi.mock("@/features/forms/ui/chat/chat-thread", () => ({
  default: () => null,
}));
vi.mock("@/features/forms/ui/chat/chat-box", () => ({
  default: ({ readDefinition }: { readDefinition: () => string }) => (
    <p>Prompt holds {readDefinition()}</p>
  ),
}));
vi.mock("@/features/forms/ui/editor/survey-creator-custom-questions", () => ({
  loadBuiltInCustomQuestionClasses: async () => [],
  customizeQuestionClassesOnCreator: vi.fn(),
}));
vi.mock("@/customizations/questions/question-registry", () => ({
  customQuestions: [],
}));
vi.mock("@/features/config/survey-license-provider", () => ({
  useSurveyLicenseKey: () => null,
}));
vi.mock("@/features/asset-storage/client", () => ({
  CreatorImageStorage: ({ children }: React.PropsWithChildren) => children,
  useStorageWithCreator: () => ({
    registerStorageHandlers: () => vi.fn(),
    isStorageReady: true,
  }),
}));
vi.mock("@/lib/designer-runtime", () => ({
  useDesignerRuntime: () => ({ stateRef: { current: {} }, definitionId: "5" }),
}));
vi.mock("@/lib/survey-extensions/ui/use-survey-extensions", () => ({
  useSurveyExtensions: () => ({ isReady: true, onCreatorCreated: vi.fn() }),
}));
vi.mock("@/lib/survey-features/data-lists", () => ({
  useConvertInlineChoicesUi: () => ({ dialog: null }),
  ConvertInlineChoicesDialog: () => null,
}));
vi.mock("@/lib/survey-features/form-diagnostics", () => ({
  applyFormDiagnosticsAudience: vi.fn(),
  useFormDiagnostics: () => ({
    initGlobals: vi.fn(),
    bindToCreator: () => vi.fn(),
  }),
}));
vi.mock("@/lib/themes/use-endatix-themes", () => ({
  useEndatixCreatorTheme: () => ({ cssVariables: {}, colorPalette: "light" }),
}));
vi.mock("@/lib/themes/creator-theme", () => ({
  applyEndatixCreatorTheme: vi.fn(),
}));

const survey = (title: string) => ({
  title,
  pages: [{ name: "p", elements: [{ type: "text", name: "q" }] }],
});
const live = survey("Live");
const head = {
  version: "3",
  contentHash: "h",
  jsonData: JSON.stringify(survey("Draft")),
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: true,
};
const draft = { formId: "42", scope: '["1","7","42"]', head };
const creator = () => mounted.creator as SurveyCreatorModel;
const theme = (currentThemeId?: string) =>
  vi.mocked(useThemeManagement).mockReturnValue({
    saveThemeHandler: async () => {},
    currentThemeId,
    isThemeDirty: false,
    themeSaveRequest: null,
    themeDeleteRequest: null,
    closeThemeDeleteRequest: vi.fn(),
  });
const assistant = (resultDefinition?: object) =>
  vi.mocked(useFormAssistant).mockReturnValue({
    isAssistantEnabled: true,
    chatContext: { formId: "42", resultDefinition },
  } as never);

async function open(props: {
  themeId?: string;
  formJson: object | null;
  draft?: typeof draft;
}) {
  const view = render(
    <FormDesignerWrapper formId="42" formName="Survey" {...props} />,
  );
  await screen.findByText("Canvas");
  // The effect that shows the survey also starts recording; an edit before it would be lost.
  await waitFor(() =>
    expect(creator().survey.getQuestionByName("q")).toBeTruthy(),
  );
  return view;
}
const retitle = (title: string) =>
  act(async () => {
    creator().survey.title = title;
  });
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const pickTheme = () =>
  act(async () => {
    creator().theme = { id: "9", themeName: "Blue" } as never;
  });
/** Whether closing the tab now would ask first. */
function leavingAsks() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

// A loaded CI runner can take longer than the default second.
configure({ asyncUtilTimeout: 5000 });

beforeEach(() => {
  stubResizeObserver();
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("performance", nodePerformance);
  mounted.creator = undefined;
  theme();
  vi.mocked(useFormAssistant).mockReturnValue({
    isAssistantEnabled: false,
  } as never);
  vi.mocked(updateFormDefinitionJsonAction).mockResolvedValue(
    Result.success("42"),
  );
  vi.mocked(updateFormThemeAction).mockResolvedValue(Result.success(undefined));
  vi.mocked(openDraftStore).mockResolvedValue({
    key: "k",
    sessionId: "tab",
    queue: undefined,
    release: vi.fn(),
    persist: async () => {},
  });
  vi.mocked(saveDraftAction).mockImplementation(async (_, __, { batch }) => ({
    kind: "acknowledged",
    acknowledgement: {
      version: "4",
      contentHash: "n",
      saveNo: batch!.saveNo,
      recordsSinceSnapshot: 1,
    },
  }));
});

describe("without a draft", () => {
  it("saves the live form only when the author presses Save", async () => {
    // Arrange
    await open({ formJson: live, themeId: "9" });
    expect(creator().survey.title).toBe("Live");
    expect(leavingAsks()).toBe(false);

    // Act
    await retitle("Edited");
    expect(leavingAsks()).toBe(true);
    expect(updateFormDefinitionJsonAction).not.toHaveBeenCalled();
    await press("Save");

    // Assert
    expect(updateFormDefinitionJsonAction).toHaveBeenCalledExactlyOnceWith(
      "42",
      false,
      survey("Edited"),
    );
    expect(updateFormThemeAction).not.toHaveBeenCalled();
    expect(leavingAsks()).toBe(false);
    expect(openDraftStore).not.toHaveBeenCalled();
    expect(saveDraftAction).not.toHaveBeenCalled();
  });

  it("saves the form and its new theme with one Save", async () => {
    // Arrange
    await open({ formJson: live });
    await pickTheme();
    await retitle("Edited");

    // Act
    await press("Save");

    // Assert
    expect(updateFormDefinitionJsonAction).toHaveBeenCalledOnce();
    expect(updateFormThemeAction).toHaveBeenCalledExactlyOnceWith({
      formId: "42",
      themeId: "9",
    });
  });

  it("puts the assistant's result on the canvas as an unsaved change", async () => {
    // Arrange
    assistant(survey("Assistant"));

    // Act
    await open({ formJson: live });

    // Assert
    await waitFor(() => expect(creator().survey.title).toBe("Assistant"));
    expect(leavingAsks()).toBe(true);
    expect(updateFormDefinitionJsonAction).not.toHaveBeenCalled();
  });

  it("asks before going back with unsaved changes", async () => {
    // Arrange
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await open({ formJson: live });
    await retitle("Edited");

    // Act
    await press(/^Back to/);

    // Assert
    expect(confirm).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("with a draft", () => {
  it("shows the draft, has no Save, and sends the last edit before going back", async () => {
    // Arrange
    const confirm = vi.spyOn(window, "confirm");
    await open({ formJson: null, draft });
    expect(creator().survey.title).toBe("Draft");
    expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();

    // Act
    await retitle("Edited");
    await press(/^Back to/);

    // Assert
    await waitFor(() => expect(push).toHaveBeenCalledWith("/forms/42"));
    expect(
      JSON.parse(vi.mocked(saveDraftAction).mock.lastCall![2].jsonData),
    ).toEqual(survey("Edited"));
    expect(confirm).not.toHaveBeenCalled();
    expect(updateFormDefinitionJsonAction).not.toHaveBeenCalled();
  });

  it("warns about an unsaved theme, and Save theme writes only the theme", async () => {
    // Arrange
    theme("9");
    await open({ formJson: null, draft });
    await pickTheme();
    expect(leavingAsks()).toBe(true);

    // Act
    await press("Save theme");

    // Assert
    expect(updateFormThemeAction).toHaveBeenCalledExactlyOnceWith({
      formId: "42",
      themeId: "9",
    });
    expect(updateFormDefinitionJsonAction).not.toHaveBeenCalled();
    expect(saveDraftAction).not.toHaveBeenCalled();
  });

  it("opens on the draft, not on the assistant's earlier result, and asks the assistant about the draft", async () => {
    // Arrange
    assistant(survey("Assistant"));

    // Act
    await open({ formJson: null, draft });

    // Assert
    expect(creator().survey.title).toBe("Draft");
    expect(screen.getByText(/^Prompt holds/).textContent).toContain(
      '"title":"Draft"',
    );
    expect(leavingAsks()).toBe(false);
    expect(saveDraftAction).not.toHaveBeenCalled();
  });

  it("keeps an edited inline image and its translations, and drops properties SurveyJS does not know", async () => {
    // Arrange
    const image = (width: number) =>
      `<img src="https://example.invalid/a.png" width="${width}">`;
    const title = { default: image(10), fr: "Carte" };
    const elements = [{ type: "text", name: "q", hint: "unknown", title }];
    const jsonData = JSON.stringify({ pages: [{ name: "p", elements }] });
    await open({
      formJson: null,
      draft: { ...draft, head: { ...head, jsonData } },
    });

    // Act
    await act(async () => {
      creator().survey.getQuestionByName("q").title = image(20);
    });
    await press(/^Back to/);

    // Assert
    await waitFor(() => expect(saveDraftAction).toHaveBeenCalled());
    const saved = JSON.parse(
      vi.mocked(saveDraftAction).mock.lastCall![2].jsonData,
    );
    expect(saved.pages[0].elements).toEqual([
      { type: "text", name: "q", title: { default: image(20), fr: "Carte" } },
    ]);
  });
});
