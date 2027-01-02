import { Component, StrictMode } from "react";
import { verifiedCheckpoints } from "@endatix/survey-journal/replay";
import {
  act,
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import type {
  Question,
  QuestionMatrixDynamicModel,
  SurveyModel,
} from "survey-core";
import { Survey } from "survey-react-ui";
import type {
  ICreatorPlugin,
  SurveyCreatorModel,
  TabJsonEditorBasePlugin,
  TabTranslationPlugin,
} from "survey-creator-core";
import "fake-indexeddb/auto";
import { clear, createStore, keys, update } from "idb-keyval";
import { writerHash } from "@endatix/survey-journal/hash";
import { webcrypto } from "node:crypto";
import { performance as nodePerformance } from "node:perf_hooks";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  onTestFinished,
} from "vitest";
import { toast } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { saveFormAccessAction } from "@/features/forms/ask-who-can-open/save-form-access.action";
import { discardDraftAction } from "@/features/forms/discard-draft/discard-draft.action";
import { readDraftAction } from "@/features/forms/edit-draft/read-draft.action";
import {
  earlierSave,
  forgetUnsavedForTests,
} from "@/features/forms/edit-draft/open-autosave";
import { saveDraftAction } from "@/features/forms/edit-draft/save-draft.action";
import {
  readPublicationAction,
  startPublicationAction,
} from "@/features/forms/publish-form/publication.action";
import { useFormAssistant } from "@/features/forms/use-cases/design-form/form-assistant.context";
import {
  useThemeManagement,
  type ThemeSaveOutcome,
} from "@/features/themes/manage-theme-editor";
import { updateFormThemeAction } from "@/features/themes/update-form-theme";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { DiscardResult } from "@/lib/survey-features/draft-autosave/controller";
import {
  openTabCopy,
  retryCopy,
  unsavedFormsOf,
  type DraftCopy,
  isSetAside,
} from "@/lib/survey-features/draft-autosave/draft-copies";
import type {
  FormPublication,
  PublicationFinding,
} from "@/lib/endatix-api/forms/publication-types";
import { Result } from "@/lib/result";
import { DesignSurveyProvider } from "@/lib/survey-features/designer/design-survey.context";
import { definitionSource } from "@/lib/survey-features/survey-design/definition-source";
import { showSurvey } from "@/lib/survey-features/survey-design/ui";
import {
  canonicalizeCreatorTabId,
  SURVEY_CREATOR_BUILT_IN_TAB,
} from "@/lib/survey-js";
import { BuiltInBrand } from "@/test/render-with-brand";
import { loadMonaco } from "@/lib/monaco/load-monaco";
import { reloadPage } from "@/lib/utils/reload-page";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { stubWebLocks } from "@/test/stubs/web-locks";
// The designer imports the editor on demand; loading it here keeps that out of the first test.
import { questionLoaderModule } from "@/lib/questions/question-loader-module";
import FormEditor from "@/features/forms/ui/editor/form-editor";
import { lastEditor } from "@/features/forms/edit-draft/draft-editor";
import { SharedDesigner } from "@/features/forms/share-designer/shared-designer";
import FormDesignerWrapper from "../form-designer-wrapper";
import { ComponentCollection } from "survey-core";
import { initializeCustomQuestions } from "@/lib/questions/infrastructure/specialized-survey-question";

const mounted = vi.hoisted(() => ({
  creator: undefined as unknown,
  /** A survey with this title breaks the canvas as it is drawn. */
  breaksOn: undefined as string | undefined,
}));
const push = vi.hoisted(() => vi.fn());
const sendPrompt = vi.hoisted(() => vi.fn());
const searchParams = vi.hoisted(() => new URLSearchParams());
const loadQuestionClasses = vi.hoisted(() => vi.fn());
const customQuestions = vi.hoisted((): string[] => []);

// The chunk of the status details, which a phone on a bad connection may never get.
const details = vi.hoisted(() => ({ isLost: false }));
vi.mock("../../../view-status/status-popover", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../view-status/status-popover")
    >();
  return {
    ...actual,
    loadDetails: () =>
      details.isLost
        ? Promise.reject(new Error("chunk"))
        : actual.loadDetails(),
  };
});
vi.mock("@/components/ui/toast", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    dismiss: vi.fn(),
  },
}));
// Without Monaco the JSON tab opens the Creator's textarea, which jsdom can run.
vi.mock("@/lib/monaco/load-monaco", () => ({
  loadedMonaco: () => undefined,
  loadMonaco: vi.fn(() => Promise.reject(new Error("no Monaco in jsdom"))),
  preloadMonaco: () => undefined,
  warmMonaco: () => undefined,
}));
vi.mock("@endatix/survey-journal/replay", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@endatix/survey-journal/replay")>();
  return {
    ...actual,
    verifiedCheckpoints: vi.fn(actual.verifiedCheckpoints),
  };
});
vi.mock("@/lib/utils/reload-page", () => ({ reloadPage: vi.fn() }));
vi.mock(
  "@/lib/survey-features/draft-autosave/draft-copies",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("@/lib/survey-features/draft-autosave/draft-copies")
      >();
    return { ...original, isSetAside: vi.fn(original.isSetAside) };
  },
);
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/forms/42/design",
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => searchParams,
}));
vi.mock("survey-creator-react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("survey-creator-react")>()),
  SurveyCreatorComponent: ({ creator }: { creator: unknown }) => {
    mounted.creator = creator;
    const { title } = (creator as SurveyCreatorModel).survey;
    if (title === mounted.breaksOn) throw new Error("Broken canvas");
    return <p>Canvas</p>;
  },
}));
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
vi.mock("@/features/themes/update-form-theme", () => ({
  updateFormThemeAction: vi.fn(),
}));
vi.mock("@/features/themes/manage-theme-editor", () => ({
  DEFAULT_THEME_ID: "0",
  DEFAULT_THEME_NAME: "default",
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
vi.mock("@/features/forms/ui/editor/survey-creator-custom-questions", () => ({
  loadBuiltInCustomQuestionClasses: loadQuestionClasses,
  customizeQuestionClassesOnCreator: vi.fn(),
}));
vi.mock("@/customizations/questions/question-registry", () => ({
  customQuestions,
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
vi.mock("@/lib/designer-runtime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/designer-runtime")>()),
  useDesignerRuntime: () => ({ stateRef: { current: {} } }),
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

vi.mock("@/features/forms/edit-draft/read-draft.action", () => ({
  readDraftAction: vi.fn(),
}));
vi.mock("@/features/forms/ask-who-can-open/save-form-access.action", () => ({
  saveFormAccessAction: vi.fn(),
}));
vi.mock("@/features/forms/discard-draft/discard-draft.action", () => ({
  discardDraftAction: vi.fn(),
}));
vi.mock("@/features/forms/publish-form/publication.action", () => ({
  startPublicationAction: vi.fn(),
  readPublicationAction: vi.fn(),
}));

const survey = (title: string) => ({
  title,
  pages: [{ name: "p", elements: [{ type: "text", name: "q" }] }],
});
const draftOf = (
  version: string,
  title: string,
  more?: Partial<FormDraft>,
) => ({
  version,
  contentHash: title,
  jsonData: JSON.stringify(survey(title)),
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: true,
  ...more,
});
const opened = draftOf("3", "Draft");
/** A designer of its own per test: this tab remembers the draft it last saved for each. */
let scope = "";
let scopes = 0;
const owner = () => ({ formId: "42", scope });
const creator = () => mounted.creator as SurveyCreatorModel;
const save = vi.mocked(saveDraftAction);
const start = vi.mocked(startPublicationAction);

const theme = (
  currentThemeId?: string,
  outcome: ThemeSaveOutcome = "unchanged",
) =>
  vi.mocked(useThemeManagement).mockReturnValue({
    saveThemeHandler: async () => outcome,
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
    sendPrompt,
  } as never);
const publication = (fields: Partial<FormPublication>) =>
  ({
    id: "77",
    formId: "42",
    mode: "publish",
    status: "completed",
    requestedAt: "2026-12-22T10:00:00Z",
    completedAt: "2026-12-22T10:00:02Z",
    draftVersion: "3",
    ...fields,
  }) as FormPublication;
const live = (fields?: Partial<FormPublication>) =>
  publication({
    committedAt: "2026-12-22T10:00:01Z",
    definitionNumber: "5",
    outcome: "published",
    ...fields,
  });
const finding = (key: string, fields?: Partial<PublicationFinding>) => ({
  key,
  code: "element/unknown-type",
  severity: "warning",
  blocking: false,
  requiresAck: true,
  message: `Finding ${key}`,
  path: { element: "/pages/name:p/elements/name:q" },
  origin: "server",
  reviewToken: `token-${key}`,
  ...fields,
});
const refused = (...findings: PublicationFinding[]) =>
  publication({
    status: "refused",
    findings: {
      draftVersion: "3",
      contentHash: "h",
      outcome: "warn",
      findings,
    },
  });
/** The run ends with this answer; a start names the draft it was given. */
const publishEndsWith = (run: FormPublication) =>
  vi.mocked(readPublicationAction).mockResolvedValue({ kind: "run", run });

type Props = Partial<React.ComponentProps<typeof FormDesignerWrapper>>;
const designer = (props: Props) => (
  <BuiltInBrand>
    <TooltipProvider>
      <FormDesignerWrapper
        formId="42"
        scope={scope}
        formName="Survey"
        draft={opened}
        canEdit
        canPublish
        mayKeepCopies
        {...props}
      />
    </TooltipProvider>
  </BuiltInBrand>
);
async function open(props: Props = {}) {
  const view = render(designer(props));
  await screen.findByText("Canvas");
  await waitFor(() =>
    expect(creator().survey.getQuestionByName("q")).toBeTruthy(),
  );
  return {
    refresh: (next: Props) => view.rerender(designer(next)),
    unmount: view.unmount,
  };
}
const retitle = (title: string) =>
  act(async () => {
    creator().survey.title = title;
  });
/** The JSON tab's address, for a designer that opens on it. */
function openAddressOfJsonTab() {
  const { pathname } = window.location;
  window.history.replaceState(null, "", `${pathname}?tab=json`);
  searchParams.set("tab", "json");
  onTestFinished(() => {
    window.history.replaceState(null, "", pathname);
    searchParams.delete("tab");
  });
}
async function openJsonTab() {
  await act(async () => {
    creator().activeTab = SURVEY_CREATOR_BUILT_IN_TAB.json;
  });
  await waitFor(() =>
    expect(creator().activeTab).toBe(SURVEY_CREATOR_BUILT_IN_TAB.json),
  );
}
async function typeJson(text: string) {
  await openJsonTab();
  await act(async () => {
    creator().getPlugin<TabJsonEditorBasePlugin>(
      SURVEY_CREATOR_BUILT_IN_TAB.json,
    ).model.text = text;
  });
}
/** Shows an error page in place of what broke, as the Hub's `error.tsx` does. */
class ErrorPage extends Component<React.PropsWithChildren> {
  state = { hasFailed: false };
  static readonly getDerivedStateFromError = () => ({ hasFailed: true });
  render() {
    return this.state.hasFailed ? "Error page" : this.props.children;
  }
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(button(name));
  });
/** Publishes from the header's button through the confirmation. */
const openDraftMenu = () =>
  act(async () => {
    fireEvent.keyDown(button("Draft actions"), { key: "Enter" });
  });
async function publish() {
  await press("Publish");
  await act(async () => {
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Publish",
      }),
    );
  });
}
const promptBox = () =>
  screen.getByLabelText<HTMLTextAreaElement>("Your prompt here");
async function ask(prompt: string) {
  fireEvent.change(promptBox(), { target: { value: prompt } });
  await act(async () => {
    fireEvent.keyDown(promptBox(), { key: "Enter" });
  });
}
const jsonText = () =>
  creator().getPlugin<TabJsonEditorBasePlugin>(SURVEY_CREATOR_BUILT_IN_TAB.json)
    .model.text;
const savedSurveys = () =>
  save.mock.calls.map(([, { jsonData }]) => JSON.parse(jsonData));
/** Sends what is waiting now, as coming back online does, instead of after the pause in editing. */
const sendNow = () =>
  act(async () => {
    window.dispatchEvent(new Event("online"));
  });
const isSaved = () => screen.findByText("Saved");
async function autosave() {
  await sendNow();
  await isSaved();
}
/** Longer than the pause after which an edit saves itself. */
const PAST_THE_DELAY = 1700;
const wait = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
/** The next save is answered only by the returned call. */
function holdNextSave() {
  let answer = () => {};
  save.mockImplementationOnce(
    (_, { version, jsonData }) =>
      new Promise((resolve) => {
        const { title } = JSON.parse(jsonData);
        const next = `${Number(version) + 1}`;
        answer = () =>
          resolve({ kind: "saved", head: draftOf(next, title, { jsonData }) });
      }),
  );
  return () => act(async () => answer());
}
const closePublish = () =>
  act(async () => {
    fireEvent.click(
      within(screen.getByRole("dialog")).getAllByText("Close")[0],
    );
  });
const conflictDialog = () =>
  screen.findByRole("alertdialog", { name: "The draft changed elsewhere" });
/** The files the author downloads from now on. */
function catchDownloads() {
  const copies: Blob[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((copy) => {
    copies.push(copy as Blob);
    return "blob:copy";
  });
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockReturnValue();
  return copies;
}
/** Whether closing the tab now would ask first. */
function leavingAsks() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

// A publication is polled every two seconds, and a loaded CI runner is slow.
configure({ asyncUtilTimeout: 6000 });

beforeEach(() => {
  forgetUnsavedForTests();
  stubResizeObserver();
  // The designer opens the tab its address names, and writes the open tab there.
  window.history.replaceState(null, "", "/");
  mounted.creator = undefined;
  mounted.breaksOn = undefined;
  loadQuestionClasses.mockResolvedValue([]);
  theme();
  vi.mocked(useFormAssistant).mockReturnValue({
    isAssistantEnabled: false,
  } as never);
  vi.mocked(updateFormThemeAction).mockResolvedValue(Result.success(undefined));
  scope = `designer-${++scopes}`;
  // jsdom has no `crypto.subtle` or `performance.mark`, which each save uses.
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("performance", nodePerformance);
  // The list of changes never loads: no publish may wait for it.
  vi.stubGlobal("fetch", (url: string) =>
    String(url).endsWith("/who-can-open")
      ? Promise.resolve(Response.json(null))
      : new Promise(() => {}),
  );
  save.mockImplementation(async (_, { version, jsonData }) => ({
    kind: "saved",
    head: draftOf(`${Number(version) + 1}`, JSON.parse(jsonData).title, {
      jsonData,
    }),
  }));
  sendPrompt.mockResolvedValue({});
  start.mockResolvedValue({ kind: "run", run: publication({}) });
  publishEndsWith(live());
  vi.mocked(readDraftAction).mockResolvedValue(
    Result.success(draftOf("3", "Draft", { hasUnpublishedChanges: false })),
  );
});

describe("saving", () => {
  it("does not read who can open the form again when the designer renders again", async () => {
    // Arrange
    const read = vi.fn<(url: string) => Promise<Response>>((url) =>
      url.endsWith("/who-can-open")
        ? Promise.resolve(Response.json(null))
        : new Promise(() => {}),
    );
    vi.stubGlobal("fetch", read);
    const reads = () =>
      read.mock.calls.filter(([url]) => String(url).endsWith("/who-can-open"))
        .length;
    const view = await open();
    await publish();
    await waitFor(() => expect(reads()).toBe(1), { timeout: 6000 });

    // Act
    view.refresh({ formName: "Renamed" });
    await wait(0);

    // Assert
    expect(reads()).toBe(1);
  });

  it("saves an edit by itself after a pause, on the version it read", async () => {
    // Arrange
    await open();
    expect(creator().survey.title).toBe("Draft");

    // Act
    await retitle("Edited");
    expect(leavingAsks()).toBe(true);
    expect(save).not.toHaveBeenCalled();

    // Assert
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save).toHaveBeenCalledWith(
      owner(),
      expect.objectContaining({
        version: "3",
        jsonData: JSON.stringify(survey("Edited")),
        batch: expect.objectContaining({ saveNo: 1 }),
      }),
    );
    await isSaved();
    await waitFor(() => expect(leavingAsks()).toBe(false));
    expect(screen.getByText("Unpublished changes")).toBeTruthy();
    expect(start).not.toHaveBeenCalled();
    expect(updateFormThemeAction).not.toHaveBeenCalled();
  });

  it("does not save a form that was only opened", async () => {
    // Act
    await open();
    await autosave();

    // Assert
    expect(save).not.toHaveBeenCalled();
    await waitFor(() => expect(leavingAsks()).toBe(false));
  });

  it("saves text the JSON tab has not applied yet, and leaves the tab open", async () => {
    // Arrange
    await open();

    // Act
    await typeJson(JSON.stringify(survey("Typed")));

    // Assert
    expect(leavingAsks()).toBe(true);
    await waitFor(() => expect(savedSurveys()).toEqual([survey("Typed")]));
    await isSaved();
    await waitFor(() => expect(leavingAsks()).toBe(false));
    expect(creator().activeTab).toBe(SURVEY_CREATOR_BUILT_IN_TAB.json);
  });

  it("says that invalid JSON is not saved, and saves it once it is fixed", async () => {
    // Arrange
    await open();
    await typeJson('{ "title": ');
    await screen.findByText("JSON has errors. Not saved");
    expect(leavingAsks()).toBe(true);

    // Act
    await typeJson(JSON.stringify(survey("Fixed")));

    // Assert
    await waitFor(() => expect(savedSurveys()).toEqual([survey("Fixed")]));
  });

  it("saves an edit made while a save was running on the version that save returned", async () => {
    // Arrange
    await open();
    await retitle("First");
    let answer!: () => void;
    save.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () => resolve({ kind: "saved", head: draftOf("4", "First") });
      }),
    );
    await sendNow();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());

    // Act
    await retitle("Second");
    await act(async () => answer());

    // Assert
    expect(leavingAsks()).toBe(true);
    await autosave();
    expect(save.mock.lastCall![1].version).toBe("4");
    expect(savedSurveys()).toEqual([survey("First"), survey("Second")]);
  });

  it("does not replace a text the author is typing on the canvas, and reads again after it", async () => {
    // Arrange
    await open();
    const field = document.createElement("span");
    field.setAttribute("contenteditable", "true");
    field.tabIndex = 0;
    document.getElementById("creator")!.append(field);
    act(() => field.focus());
    expect(document.activeElement).toBe(field);
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("9", "Theirs")),
    );

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    expect(creator().survey.title).toBe("Draft");
    await act(async () => field.blur());
    await waitFor(() => expect(creator().survey.title).toBe("Theirs"));
  });

  it("stays with the account that opened it when a page refresh comes from another one", async () => {
    // Arrange
    const { refresh } = await open();
    await retitle("Edited");
    refresh({ scope: JSON.stringify(["1", "8", "42"]), formName: "Renamed" });
    expect(creator().survey.title).toBe("Edited");

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await publish();

    // Assert
    await waitFor(() => expect(start).toHaveBeenCalledOnce());
    expect(start.mock.lastCall![0]).toEqual(owner());
    expect(save.mock.lastCall![0]).toEqual(owner());
    await waitFor(() => expect(readDraftAction).toHaveBeenCalled());
    for (const [reader] of vi.mocked(readDraftAction).mock.calls)
      expect(reader).toEqual(owner());
  });

  it("publishes the version that a save still running returns", async () => {
    // Arrange
    await open();
    await retitle("First");
    let answer!: () => void;
    save.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () => resolve({ kind: "saved", head: draftOf("4", "First") });
      }),
    );
    await publish();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    await retitle("Second");
    expect(start).not.toHaveBeenCalled();

    // Act
    await act(async () => answer());

    // Assert
    await waitFor(() => expect(start).toHaveBeenCalledOnce());
    expect(start.mock.lastCall![1].version).toBe("4");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.lastCall![1].version).toBe("4");
  });

  it.each(["Survey", "New Form"])(
    "shows the name %s as plain text without the permission to edit",
    async (formName) => {
      // Act
      await open({ canEdit: false, formName });

      // Assert
      expect(screen.getByText(formName).closest("button")).toBeNull();
      expect(screen.queryByDisplayValue(formName)).toBeNull();
    },
  );

  it("starts a new form with its name ready to type", async () => {
    // Act
    await open({ formName: "New Form" });

    // Assert
    expect(screen.getByDisplayValue("New Form")).toBeTruthy();
  });

  it("keeps the canvas and its version when the page refreshes with another draft", async () => {
    // Arrange
    const { refresh } = await open();
    await retitle("Edited");

    // Act
    refresh({ draft: draftOf("9", "Theirs") });

    // Assert
    expect(creator().survey.title).toBe("Edited");
    await autosave();
    expect(save.mock.lastCall![1].version).toBe("3");
  });

  it("keeps the edits and says why they are not saved, and Retry saves them", async () => {
    // Arrange
    await open();
    await retitle("Edited");
    save.mockRejectedValueOnce(new Error("offline"));

    // Act
    await sendNow();

    // Assert
    await screen.findByText(/^Not saved yet. Could not reach the server/);
    expect(leavingAsks()).toBe(true);
    screen.getByRole("button", { name: "Download my copy" });
    await press("Retry");
    await isSaved();
    expect(savedSurveys().at(-1)).toEqual(survey("Edited"));
    await waitFor(() => expect(leavingAsks()).toBe(false));
  });

  it("offers to sign in from another tab, and saves when the author comes back", async () => {
    // Arrange
    await open();
    await retitle("Edited");
    save.mockResolvedValueOnce({ kind: "auth", message: "Signed out." });
    await sendNow();
    const signIn = await screen.findByRole("link", { name: "Sign in" });
    expect(signIn.getAttribute("target")).toBe("_blank");
    expect(leavingAsks()).toBe(true);

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    await isSaved();
    expect(savedSurveys().at(-1)).toEqual(survey("Edited"));
  });

  it("does not let the author edit where a browser cannot save", async () => {
    // Arrange
    vi.stubGlobal("crypto", { randomUUID: () => "id" });

    // Act
    await open();

    // Assert
    screen.getByText(/needs a secure connection/);
    expect(document.getElementById("creator")!.hasAttribute("inert")).toBe(
      true,
    );
    expect(creator().survey.title).toBe("Draft");
  });

  it("shows another editor's save when the author comes back to the tab", async () => {
    // Arrange
    await open();
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("9", "Theirs")),
    );

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    await waitFor(() => expect(creator().survey.title).toBe("Theirs"));
    await retitle("Next");
    await autosave();
    expect(savedSurveys()).toEqual([survey("Next")]);
    expect(save.mock.lastCall![1].version).toBe("9");
  });

  it("keeps properties SurveyJS does not know when an inline image was edited", async () => {
    // Arrange
    const image = (width: number) =>
      `<img src="https://example.invalid/a.png" width="${width}">`;
    const title = { default: image(10), fr: "Carte" };
    const question = { type: "text", name: "q", hint: "unknown", title };
    const jsonData = JSON.stringify({
      pages: [{ name: "p", elements: [question] }],
    });
    await open({ draft: { ...opened, jsonData } });

    // Act
    await act(async () => {
      creator().survey.getQuestionByName("q").title = image(20);
    });
    await autosave();

    // Assert
    expect(savedSurveys()[0].pages[0].elements).toEqual([
      { ...question, title: { default: image(20), fr: "Carte" } },
    ]);
  });
});

describe("a Hub that was updated while the designer was open", () => {
  const updated = () => new UnrecognizedActionError("not found");
  const theLine = () => screen.findByText(/^Not saved. The Hub was updated/);

  it("keeps the edits, offers a copy and a reload, and does not send again", async () => {
    // Arrange
    await open();
    await retitle("Edited");
    save.mockRejectedValue(updated());
    await sendNow();
    await theLine();

    // Act
    await sendNow();

    // Assert
    expect(save).toHaveBeenCalledOnce();
    expect(leavingAsks()).toBe(true);
    button("Download my copy");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    await press("Reload page");
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it("puts text the JSON tab has not applied yet in the copy", async () => {
    // Arrange
    const copies = catchDownloads();
    await open();
    await retitle("Edited");
    save.mockRejectedValue(updated());
    await sendNow();
    await theLine();
    await typeJson(JSON.stringify(survey("Typed")));

    // Act
    await press("Download my copy");

    // Assert
    expect(JSON.parse(await copies[0].text())).toEqual(survey("Typed"));
  });

  it("is found out when the author comes back, and later edits count as unsaved", async () => {
    // Arrange
    await open();
    vi.mocked(readDraftAction).mockRejectedValue(updated());

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    await screen.findByText(/^The Hub was updated/);
    expect(leavingAsks()).toBe(false);
    await retitle("Edited");
    await theLine();
    expect(leavingAsks()).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it("is what Publish says about edits it cannot save", async () => {
    // Arrange
    await open();
    await retitle("Edited");
    save.mockRejectedValue(updated());

    // Act
    await publish();

    // Assert
    await theLine();
    expect(vi.mocked(toast.error).mock.lastCall![0]).toMatch(
      /^The Hub was updated/,
    );
    expect(start).not.toHaveBeenCalled();
  });

  it("is what Publish says with nothing to save, and offers the reload", async () => {
    // Arrange
    await open();
    start.mockRejectedValue(updated());

    // Act
    await publish();

    // Assert
    const dialog = await screen.findByRole("dialog", {
      name: "The form was not published",
    });
    within(dialog).getByText(/^The Hub was updated/);
    expect(
      within(dialog).queryByRole("button", { name: "Try again" }),
    ).toBeNull();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Reload page" }),
    );
    expect(reloadPage).toHaveBeenCalledOnce();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await screen.findByText(/^The Hub was updated/);
  });

  it("is what saving one's own version in a conflict says", async () => {
    // Arrange
    await open();
    await retitle("Edited");
    save.mockResolvedValueOnce({ kind: "stale", head: draftOf("9", "Theirs") });
    await sendNow();
    await conflictDialog();
    save.mockRejectedValue(updated());

    // Act
    await press("Save my version");

    // Assert
    await theLine();
    expect(leavingAsks()).toBe(true);
    expect(creator().survey.title).toBe("Edited");
  });

  it("is what Save theme says", async () => {
    // Arrange
    theme("9");
    await open();
    await act(async () => {
      creator().theme = { id: "9", themeName: "Night" } as never;
    });
    vi.mocked(updateFormThemeAction).mockRejectedValue(updated());

    // Act
    await press("Save theme");

    // Assert
    expect(vi.mocked(toast.error).mock.lastCall![0]).toMatch(
      /^The Hub was updated/,
    );
  });
});

describe("a form too large to save", () => {
  it("says so without a Retry, in Publish too, and saves once it is smaller", async () => {
    // Arrange
    await open();
    await retitle("x".repeat(21_000_000));

    // Act
    await publish();

    // Assert
    await screen.findByText(/^Not saved. This form is too large to save/);
    expect(vi.mocked(toast.error).mock.lastCall![0]).toMatch(/too large/);
    expect(leavingAsks()).toBe(true);
    button("Download my copy");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(save).not.toHaveBeenCalled();
    await retitle("Smaller");
    await autosave();
    expect(savedSurveys()).toEqual([survey("Smaller")]);
  });
});

describe("text still being typed on the canvas", () => {
  const PIXEL =
    "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  /** The Creator's inline editor of a title; the canvas itself is mocked. */
  function titleField(text = "Draft") {
    const editor = document.createElement("span");
    editor.className = "svc-string-editor";
    const field = document.createElement("span");
    field.setAttribute("contenteditable", "true");
    field.tabIndex = 0;
    field.textContent = text;
    editor.append(field);
    document.getElementById("creator")!.append(editor);
    return field;
  }
  /** Fields as SurveyJS renders them for the side panel and the Translations tab; the canvas itself is mocked. */
  function renderFields(fields: SurveyModel) {
    const container = document.createElement("div");
    document.getElementById("creator")!.append(container);
    render(<Survey model={fields} />, { container });
  }
  /** The side panel's field for a property of the question, or of the form. */
  function propertyField(property: string, of = "question") {
    const { survey } = creator();
    creator().selectElement(
      of === "form" ? survey : survey.getAllQuestions()[0],
    );
    const { propertyGrid } = creator();
    const question = propertyGrid.getQuestionByName(property);
    // Each category of the side panel is a page.
    propertyGrid.currentPage = question.page;
    renderFields(propertyGrid);
    return document
      .getElementById(question.renderedId)!
      .querySelector<HTMLInputElement>(
        "input:not([type='file'], [type='color']), textarea",
      )!;
  }
  async function openTranslations() {
    const { translation } = SURVEY_CREATOR_BUILT_IN_TAB;
    await act(async () => {
      creator().activeTab = translation;
    });
    return creator().getPlugin<TabTranslationPlugin>(translation).model;
  }
  const inputOf = (question: Question) =>
    document.getElementById(question.inputId) as HTMLInputElement;
  const type = (field: HTMLElement, text: string) =>
    act(async () => {
      if ("value" in field)
        return void fireEvent.input(field, { target: { value: text } });
      field.textContent = text;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  /** Letting go of Enter stores the text of a field that still has the focus. */
  const storeWithEnter = (field: HTMLElement) =>
    act(async () => void fireEvent.keyUp(field, { keyCode: 13 }));
  const focus = (field: HTMLElement) => act(async () => field.focus());

  it("is not saved, and closing the tab asks first, until the Creator takes it", async () => {
    // Arrange
    await open();
    await isSaved();
    const field = titleField();
    await focus(field);

    // Act
    await type(field, "Typed");

    // Assert
    await screen.findByText("Not saved yet");
    expect(screen.queryByText("Saved")).toBeNull();
    expect(leavingAsks()).toBe(true);
    await act(async () => {
      field.blur();
      creator().survey.title = "Typed";
    });
    await autosave();
    expect(savedSurveys()).toEqual([survey("Typed")]);
    await waitFor(() => expect(leavingAsks()).toBe(false));
  });

  it("counts for nothing when a field is only clicked, or typed back", async () => {
    // Arrange
    await open();
    const field = titleField();

    // Act & Assert
    await focus(field);
    await isSaved();
    await waitFor(() => expect(leavingAsks()).toBe(false));
    await type(field, "Draft!");
    expect(leavingAsks()).toBe(true);
    await type(field, "Draft");
    await isSaved();
    await waitFor(() => expect(leavingAsks()).toBe(false));
  });

  it("does not show as saved between leaving the field and saving", async () => {
    // Arrange
    await open();
    const field = titleField();
    const button = document.createElement("button");
    document.getElementById("creator")!.append(button);
    await focus(field);
    await type(field, "Typed");
    const status = await screen.findByText("Not saved yet");
    const shown: string[] = [];
    const watcher = new MutationObserver(() =>
      shown.push(status.textContent ?? ""),
    );
    watcher.observe(status, { characterData: true, subtree: true });
    // As the Creator does when the click that leaves the field adds a question.
    field.addEventListener("blur", () => {
      setTimeout(() => {
        creator().survey.title = "Typed";
      });
    });

    // Act: without `act`, which would render everything at once.
    button.focus();
    await waitFor(() => expect(shown).not.toEqual([]));

    // Assert
    expect(shown[0]).toBe("Saving…");
    watcher.disconnect();
  });

  it("still counts when the Creator refuses it and returns to the field", async () => {
    // Arrange
    await open();
    const field = titleField();
    field.addEventListener("blur", () => field.focus(), { once: true });
    await focus(field);
    await type(field, "");

    // Act
    await act(async () => field.blur());

    // Assert
    expect(document.activeElement).toBe(field);
    expect(leavingAsks()).toBe(true);
    await type(field, "Another");
    expect(leavingAsks()).toBe(true);
  });

  it("is taken when the window loses focus, and counts again after the author returns", async () => {
    // Arrange
    await open();
    const field = propertyField("name");
    await focus(field);
    await type(field, "renamed");
    expect(leavingAsks()).toBe(true);
    const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(false);

    // Act: the field stays the active element while another window is in front.
    await act(async () => void fireEvent.focusOut(field));

    // Assert
    expect(document.activeElement).toBe(field);
    await autosave();
    expect(savedSurveys()[0].pages[0].elements[0].name).toBe("renamed");
    await waitFor(() => expect(leavingAsks()).toBe(false));
    hasFocus.mockReturnValue(true);
    await act(async () => void fireEvent.focusIn(field));
    await isSaved();
    await type(field, "again");
    expect(leavingAsks()).toBe(true);
  });

  it("is on the canvas again, and saved with my version, when a conflict takes it and the designer is left", async () => {
    // Arrange
    const { unmount } = await open();
    let answer = () => {};
    save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () =>
            resolve({ kind: "stale", head: draftOf("9", "Theirs") });
        }),
    );
    await retitle("Mine");
    await sendNow();
    const field = propertyField("name");
    await focus(field);
    await type(field, "renamed");
    await act(async () => answer());
    await conflictDialog();
    expect(leavingAsks()).toBe(true);
    unmount();
    render(designer({}));
    await conflictDialog();
    await waitFor(() => expect(creator().survey.title).toBe("Mine"));
    const reopened = creator().survey.getAllQuestions()[0].name;

    // Act
    await press("Save my version");

    // Assert
    await isSaved();
    expect(reopened).toBe("renamed");
    expect(savedSurveys().at(-1)).toMatchObject({
      title: "Mine",
      pages: [{ elements: [{ name: "renamed" }] }],
    });
    expect(creator().survey.getAllQuestions()[0].name).toBe("renamed");
  });

  it("no longer counts once its field is gone from the page", async () => {
    // Arrange
    await open();
    const field = titleField();
    await focus(field);
    await type(field, "Typed");
    expect(leavingAsks()).toBe(true);

    // Act
    field.parentElement!.remove();
    await retitle("Replaced");
    await autosave();

    // Assert
    await waitFor(() => expect(leavingAsks()).toBe(false));
  });

  it("can be published: the button is not held back by a draft that is live", async () => {
    // Arrange
    await open({
      draft: { ...opened, hasUnpublishedChanges: false },
    });
    const isHeldBack = () =>
      button("Publish").getAttribute("aria-disabled") === "true" ||
      button("Publish").hasAttribute("disabled");
    expect(isHeldBack()).toBe(true);
    const field = titleField();
    await focus(field);

    // Act
    await type(field, "Typed");

    // Assert
    expect(isHeldBack()).toBe(false);
  });

  it("counts in a side panel field that is stored when it loses focus", async () => {
    // Arrange
    await open();
    const field = propertyField("name");
    await focus(field);
    await isSaved();

    // Act
    await type(field, "renamed");

    // Assert
    await screen.findByText("Not saved yet");
    expect(leavingAsks()).toBe(true);
  });

  it("counts in an expression that became valid while it was typed", async () => {
    // Arrange
    await open();
    const field = propertyField("visibleIf");
    await focus(field);
    await type(field, "{q} = ");
    await act(async () => field.blur());
    await focus(field);
    await type(field, "{q} = 1");
    await autosave();
    expect(savedSurveys().at(-1).pages[0].elements[0].visibleIf).toBe(
      "{q} = 1",
    );
    await waitFor(() => expect(leavingAsks()).toBe(false));

    // Act
    await type(field, "{q} = 12");

    // Assert
    await screen.findByText("Not saved yet");
    expect(leavingAsks()).toBe(true);
  });

  it("counts in the link of an image, and not on a click into an uploaded one", async () => {
    // Arrange
    const jsonData = JSON.stringify({ ...survey("Draft"), logo: PIXEL });
    await open({ draft: { ...opened, jsonData } });
    const field = propertyField("logo", "form");
    expect(field.value).toBe("");
    await focus(field);
    await isSaved();
    // The question goes a moment after the text says so.
    await waitFor(() => expect(leavingAsks()).toBe(false));

    // Act
    await type(field, "https://example.invalid/logo.png");

    // Assert
    await screen.findByText("Not saved yet");
    expect(leavingAsks()).toBe(true);
    await act(async () => field.blur());
    await autosave();
    expect(savedSurveys().at(-1).logo).toBe("https://example.invalid/logo.png");
    await waitFor(() => expect(leavingAsks()).toBe(false));
  });

  it("counts in a colour", async () => {
    // Arrange
    const map = { type: "imagemap", name: "q" };
    const jsonData = JSON.stringify({ elements: [map] });
    await open({ draft: { ...opened, jsonData } });
    const field = propertyField("idleFillColor");
    await focus(field);
    await isSaved();

    // Act
    await type(field, "#ff0000");

    // Assert
    expect(leavingAsks()).toBe(true);
    await act(async () => field.blur());
    await autosave();
    await waitFor(() => expect(leavingAsks()).toBe(false));
  });

  it.each(["05", "5.0"])(
    "no longer counts once Enter stored the number %s, until it is typed back",
    async (text) => {
      // Arrange
      await open();
      const field = propertyField("maxLength");
      await focus(field);
      await type(field, text);
      expect(leavingAsks()).toBe(true);

      // Act
      await storeWithEnter(field);
      await autosave();

      // Assert
      expect(savedSurveys()[0].pages[0].elements[0].maxLength).toBe(5);
      await isSaved();
      await waitFor(() => expect(leavingAsks()).toBe(false));
      await type(field, "");
      expect(leavingAsks()).toBe(true);
    },
  );

  it("counts in the value of a choice", async () => {
    // Arrange
    const choice = { type: "dropdown", name: "q", choices: ["a", "b"] };
    const jsonData = JSON.stringify({ elements: [choice] });
    await open({ draft: { ...opened, jsonData } });
    propertyField("choices");
    const choices = creator().propertyGrid.getQuestionByName(
      "choices",
    ) as QuestionMatrixDynamicModel;
    const field = inputOf(choices.visibleRows[1].cells[0].question);
    expect(field.value).toBe("b");
    await focus(field);
    await isSaved();

    // Act
    await type(field, "renamed");

    // Assert
    await screen.findByText("Not saved yet");
    expect(leavingAsks()).toBe(true);
  });

  it("counts in a translation", async () => {
    // Arrange
    await open();
    const { stringsSurvey } = await openTranslations();
    renderFields(stringsSurvey);
    const text = stringsSurvey
      .getAllQuestions()
      .flatMap((question) => question.getNestedQuestions())
      .find(({ value }) => value === "Draft")!;
    const field = inputOf(text);
    await focus(field);
    await isSaved();

    // Act
    await type(field, "Entwurf");

    // Assert
    await screen.findByText("Not saved yet");
    expect(leavingAsks()).toBe(true);
  });

  it("does not build the translations of other questions for a click", async () => {
    // Arrange
    const choice = (name: string) => ({
      type: "dropdown",
      name,
      choices: [{ value: 1, text: "One" }],
    });
    const jsonData = JSON.stringify({ elements: [choice("q"), choice("r")] });
    await open({ draft: { ...opened, jsonData } });
    const { stringsSurvey } = await openTranslations();
    const search = document.createElement("input");
    document.getElementById("creator")!.append(search);
    const listed = stringsSurvey
      .getAllQuestions()
      .map((question) => vi.spyOn(question, "getNestedQuestions"));
    expect(listed.length).toBeGreaterThan(1);

    // Act & Assert
    await focus(search);
    for (const list of listed) expect(list).not.toHaveBeenCalled();
  });

  it("does not count where nothing waits for the field to lose focus", async () => {
    // Arrange
    await open();
    const search = document.createElement("input");
    document.getElementById("creator")!.append(search);

    for (const field of [search, propertyField("placeholder")]) {
      // Act
      await focus(field);
      await type(field, "7");

      // Assert
      await isSaved();
      // The question goes a moment after the text says so.
      await waitFor(() => expect(leavingAsks()).toBe(false));
    }
  });
});

describe("a form the API refuses", () => {
  const REASON = "Question 'q' has no type";
  /** This tab keeps no copy, and says so too. */
  const SHOWN = new RegExp(`^Not saved\\. ${REASON}`);

  it("keeps showing the API's reason until the form is corrected", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "rejected", message: REASON });
    await open();
    await retitle("Refused");
    await sendNow();
    await screen.findByText(SHOWN);

    // Act & Assert
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await screen.findByText(SHOWN);
    await press("Retry");
    await screen.findByText(SHOWN);
    await publish();
    await screen.findByText(SHOWN);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(REASON);
    expect(save).toHaveBeenCalledOnce();
    await retitle("Corrected");
    await autosave();
    expect(savedSurveys().at(-1)).toEqual(survey("Corrected"));
  });
});

describe("after an inline image edit", () => {
  it("still saves what SurveyJS does not know once the JSON tab was saved", async () => {
    // Arrange
    const image = (width: number) =>
      `<img src="https://example.invalid/a.png" width="${width}">`;
    const question = { type: "text", name: "q", hint: "unknown" };
    const whole = (width: number, title?: string) => ({
      ...(title && { title }),
      pages: [{ name: "p", elements: [{ ...question, title: image(width) }] }],
    });
    await open({ draft: { ...opened, jsonData: JSON.stringify(whole(10)) } });
    await act(async () => {
      creator().survey.getQuestionByName("q").title = image(20);
    });
    await autosave();
    await openJsonTab();
    await typeJson(
      JSON.stringify({ ...JSON.parse(jsonText()), title: "Typed" }),
    );
    await waitFor(() =>
      expect(savedSurveys().at(-1)).toEqual(whole(20, "Typed")),
    );
    await act(async () => {
      creator().activeTab = SURVEY_CREATOR_BUILT_IN_TAB.designer;
    });

    // Act
    await retitle("Edited");
    await autosave();

    // Assert
    expect(savedSurveys().at(-1)).toEqual(whole(20, "Edited"));
    expect(save.mock.lastCall![1].batch).toBeUndefined();
  });
});

describe("the size of a save", () => {
  const marker = "Only in the survey";
  const large = {
    ...survey("Draft"),
    description: marker,
  };
  const copiesIn = (request: object) =>
    JSON.stringify(request).split(marker).length - 1;
  const openLarge = () =>
    open({ draft: { ...opened, jsonData: JSON.stringify(large) } });

  it("carries the survey once beside the journal of an edit", async () => {
    // Arrange
    await openLarge();

    // Act
    await retitle("Edited");
    await autosave();

    // Assert
    const [, request] = save.mock.lastCall!;
    expect(request.batch?.records).toHaveLength(1);
    expect(JSON.parse(request.jsonData)).toEqual({ ...large, title: "Edited" });
    expect(copiesIn(request)).toBe(1);
  });

  it("carries the survey once when the JSON tab's text replaces the canvas", async () => {
    // Arrange
    await openLarge();
    await typeJson(JSON.stringify({ ...large, title: "Typed" }));

    // Act
    await act(async () => {
      creator().activeTab = SURVEY_CREATOR_BUILT_IN_TAB.designer;
    });
    await autosave();

    // Assert
    const sent = save.mock.calls.map(([, request]) => copiesIn(request));
    expect(savedSurveys().at(-1).title).toBe("Typed");
    expect(new Set(sent)).toEqual(new Set([1]));
  });
});

describe("properties SurveyJS does not know", () => {
  const known = { type: "text", name: "q" };
  const whole = (title: string) => ({
    title,
    pages: [{ name: "p", elements: [{ ...known, hint: "unknown" }] }],
  });
  const stored = (version: string, title: string) =>
    draftOf(version, title, { jsonData: JSON.stringify(whole(title)) });

  it.each<[string, () => Promise<unknown>]>([
    ["the opened draft", async () => {}],
    [
      "a draft read when the author came back",
      async () => {
        vi.mocked(readDraftAction).mockResolvedValue(
          Result.success(stored("9", "Theirs")),
        );
        await act(async () => {
          window.dispatchEvent(new Event("focus"));
        });
        await waitFor(() => expect(creator().survey.title).toBe("Theirs"));
      },
    ],
  ])("are kept by an edit on %s", async (_, arrive) => {
    // Arrange
    await open({ draft: stored("3", "Draft") });
    await arrive();

    // Act
    await retitle("Edited");
    await autosave();

    // Assert
    expect(savedSurveys()).toEqual([whole("Edited")]);
  });

  it("are kept by text saved from the JSON tab", async () => {
    // Arrange
    await open({ draft: stored("3", "Draft") });

    // Act
    await openJsonTab();
    await typeJson(
      JSON.stringify({ ...JSON.parse(jsonText()), title: "Typed" }),
    );

    // Assert
    await waitFor(() => expect(savedSurveys()).toEqual([whole("Typed")]));
  });

  it("do not hold back an edit that cannot be matched to them", async () => {
    // Arrange
    const unknown = { type: "mysteryWidget", name: "m" };
    const jsonData = JSON.stringify({
      pages: [{ name: "p", elements: [known, unknown] }],
    });
    await open({ draft: { ...opened, jsonData } });

    // Act
    await act(async () => {
      creator().survey.getQuestionByName("q").title = "Edited";
    });
    await autosave();

    // Assert
    expect(savedSurveys()[0].pages[0].elements).toEqual([
      { ...known, title: "Edited" },
    ]);
  });
});

describe("text that is lost when the assistant's panel replaces the editor", () => {
  it("is reported at once, and not again after later edits were saved", async () => {
    // Arrange
    const { refresh, unmount } = await open();
    await typeJson('{ "title": ');
    await screen.findByText(/JSON has errors/);
    assistant();

    // Act
    refresh({});
    await waitFor(() => expect(toast.error).toHaveBeenCalled());

    // Assert
    expect(vi.mocked(toast.error).mock.calls).toEqual([
      [expect.stringContaining("did not reach the server")],
    ]);
    await waitFor(() =>
      expect(screen.queryByText(/JSON has errors/)).toBeNull(),
    );
    expect(save).not.toHaveBeenCalled();
    await retitle("Next");
    await autosave();
    unmount();
    await wait(100);
    expect(toast.error).toHaveBeenCalledOnce();
  });
});

describe("an edit that cannot be saved", () => {
  /** The next edits cannot be matched to the source that an image conversion left. */
  const blockEdits = () =>
    vi
      .spyOn(definitionSource(creator())!, "wholeSurvey")
      .mockImplementation(() => {
        throw new Error("ambiguous");
      });

  it("is not replaced by someone else's draft when the author comes back to the tab", async () => {
    // Arrange
    await open();
    blockEdits();
    await retitle("Mine");
    await screen.findByText(/does not match the converted definition/);
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("9", "Theirs")),
    );

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    expect(readDraftAction).toHaveBeenCalled();
    expect(creator().survey.title).toBe("Mine");
    expect(leavingAsks()).toBe(true);
  });

  it("is reported as lost when the page closes without asking", async () => {
    // Arrange
    const { unmount } = await open();
    blockEdits();
    await retitle("Mine");

    // Act
    unmount();

    // Assert
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("did not reach the server"),
      ),
    );
  });

  it("says why text the JSON tab accepts is not saved", async () => {
    // Arrange
    await open();
    vi.spyOn(definitionSource(creator())!, "prepare").mockImplementation(() => {
      throw new Error("ambiguous");
    });

    // Act
    await typeJson(JSON.stringify(survey("Typed")));

    // Assert
    await screen.findByText(/Not saved\. Cannot safely match this edit/);
    expect(save).not.toHaveBeenCalled();
  });

  it("does not try the same JSON text again, only newer text", async () => {
    // Arrange
    await open();
    const prepare = vi
      .spyOn(definitionSource(creator())!, "prepare")
      .mockImplementation(() => {
        throw new Error("ambiguous");
      });
    await typeJson(JSON.stringify(survey("Typed")));
    await waitFor(() => expect(prepare).toHaveBeenCalledOnce());

    // Act
    await wait(PAST_THE_DELAY);

    // Assert
    expect(prepare).toHaveBeenCalledOnce();
    prepare.mockRestore();
    await typeJson(JSON.stringify(survey("Typed again")));
    await waitFor(() =>
      expect(savedSurveys()).toEqual([survey("Typed again")]),
    );
  });

  it("waits for a pause before it saves JSON text", async () => {
    // Arrange
    await open();

    // Act
    for (const title of ["T", "Ty", "Typ"]) {
      await typeJson(JSON.stringify(survey(title)));
      await wait(900);
    }

    // Assert
    expect(save).not.toHaveBeenCalled();
    await waitFor(() => expect(savedSurveys()).toEqual([survey("Typ")]));
  });
});

describe("opening the designer again from the browser's history", () => {
  it("takes no edit until the save that was still running has ended", async () => {
    // Arrange
    let answer = () => {};
    save.mockImplementationOnce(
      (_, { jsonData }) =>
        new Promise((resolve) => {
          answer = () =>
            resolve({
              kind: "saved",
              head: draftOf("4", "Edited", { jsonData }),
            });
        }),
    );
    const { unmount } = await open();
    await retitle("Edited");
    unmount();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    const isInert = () =>
      document.getElementById("creator")!.hasAttribute("inert");

    // Act
    render(designer({ draft: opened }));
    await screen.findByText("Finishing your last save…");

    // Assert
    expect(isInert()).toBe(true);
    await publish();
    expect(start).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledOnce();
    // A canvas without the draft would say that the form is empty.
    screen.getByText("Loading designer...");
    expect(screen.queryByText("Canvas")).toBeNull();
    await act(async () => answer());
    await screen.findByText("Canvas");
    expect(creator().survey.title).toBe("Edited");
    expect(isInert()).toBe(false);
    await retitle("Next");
    await autosave();
    expect(save.mock.lastCall![1].version).toBe("4");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("keeps a press on Preview made while the earlier save runs", async () => {
    // Arrange
    let answer = () => {};
    save.mockImplementationOnce(
      (_, { jsonData }) =>
        new Promise((resolve) => {
          answer = () =>
            resolve({
              kind: "saved",
              head: { ...opened, version: "4", jsonData },
            });
        }),
    );
    onTestFinished(() => {
      searchParams.delete("tab");
      window.history.replaceState(null, "", "/");
    });
    const { unmount } = await open();
    await retitle("Edited");
    unmount();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    mounted.creator = undefined;
    render(designer({ draft: opened }));
    await screen.findByText("Finishing your last save…");
    // The Creator is built by now; only the draft is still to come.
    await wait(100);

    // Act
    await press("Preview");
    await act(async () => answer());
    await screen.findByText("Canvas");

    // Assert
    expect(creator().activeTab).toBe(SURVEY_CREATOR_BUILT_IN_TAB.preview);
    expect(window.location.search).toBe("?tab=preview");
  });

  it("lets the author go Back without a question while the earlier save runs", async () => {
    // Arrange
    const confirm = vi.fn();
    vi.stubGlobal("confirm", confirm);
    save.mockReturnValueOnce(new Promise(() => {}));
    const { unmount } = await open();
    await retitle("Edited");
    unmount();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    render(designer({ draft: opened }));
    await screen.findByText("Finishing your last save…");

    // Act
    await press("Back to Overview");

    // Assert
    await waitFor(() => expect(push).toHaveBeenCalledWith("/forms/42"));
    expect(confirm).not.toHaveBeenCalled();
  });

  it("takes no prompt for the assistant until the earlier save has ended", async () => {
    // Arrange
    assistant();
    let answer = () => {};
    save.mockImplementationOnce(
      (_, { jsonData }) =>
        new Promise((resolve) => {
          answer = () =>
            resolve({
              kind: "saved",
              head: draftOf("4", "Edited", { jsonData }),
            });
        }),
    );
    const { unmount } = await open();
    await retitle("Edited");
    unmount();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    render(designer({ draft: opened }));
    await screen.findByText("Finishing your last save…");

    // Act
    await ask("Add a page");

    // Assert
    expect(sendPrompt).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining("Your last save has not finished yet"),
    );
    expect(promptBox().value).toBe("Add a page");
    await act(async () => answer());
    await screen.findByText("Canvas");
    await ask("Add a page");
    expect(JSON.parse(sendPrompt.mock.lastCall![1])).toEqual(survey("Edited"));
  });

  it("opens the draft this tab last saved, not the one the page was read with", async () => {
    // Arrange
    const { unmount } = await open();
    await retitle("Edited");
    await autosave();
    unmount();

    // Act: Back and Forward show the page as it was first read.
    await open({ draft: opened });

    // Assert
    expect(creator().survey.title).toBe("Edited");
    await retitle("Next");
    await autosave();
    expect(save.mock.lastCall![1].version).toBe("4");
  });

  it("opens the page's draft when that one is newer", async () => {
    // Arrange
    const { unmount } = await open();
    await retitle("Edited");
    await autosave();
    unmount();

    // Act
    await open({ draft: draftOf("10", "Theirs") });

    // Assert
    expect(creator().survey.title).toBe("Theirs");
  });

  it.each([
    ["is slow", () => new Promise<never>(() => {})],
    ["fails", () => Promise.reject(new Error("offline"))],
  ])(
    "is reported before the next editor opens, when that %s",
    async (_, load) => {
      // Arrange
      const { refresh, unmount } = await open();
      await retitle("Edited");
      await autosave();
      await typeJson('{ "title": ');
      await screen.findByText(/JSON has errors/);
      loadQuestionClasses.mockImplementation(load);
      assistant();
      const lost = () =>
        vi
          .mocked(toast.error)
          .mock.calls.filter(([said]) => `${said}`.includes("did not reach"));

      // Act
      refresh({});
      await waitFor(() =>
        expect(screen.queryByText(/JSON has errors/)).toBeNull(),
      );
      const beforeClosing = lost().length;
      unmount();
      await wait(100);

      // Assert
      expect(beforeClosing).toBe(1);
      expect(lost()).toHaveLength(1);
    },
  );

  it("is reported once when an earlier edit did not reach the server either", async () => {
    // Arrange
    save.mockResolvedValue({ kind: "error", message: "No." });
    const { unmount } = await open();
    await retitle("Edited");
    await typeJson('{ "title": ');
    await screen.findByText(/JSON has errors/);

    // Act
    unmount();
    await waitFor(() => expect(save).toHaveBeenCalled());
    await wait(300);

    // Assert
    expect(vi.mocked(toast.error).mock.calls).toEqual([
      [expect.stringContaining("did not reach the server")],
    ]);
  });

  it("is reported once when the right to edit goes and comes back", async () => {
    // Arrange
    const { refresh } = await open();
    await typeJson('{ "title": ');
    await screen.findByText(/JSON has errors/);

    // Act
    refresh({ canEdit: false });
    await wait(100);
    refresh({ canEdit: true });
    await wait(300);

    // Assert
    expect(vi.mocked(toast.error).mock.calls).toEqual([
      [expect.stringContaining("did not reach the server")],
    ]);
  });
});

describe("an editor that is still being built when its build starts again", () => {
  /** Question types arrive one load at a time, in the order they were asked for. */
  function holdLoads() {
    const waiting: (() => void)[] = [];
    loadQuestionClasses.mockImplementation(
      () => new Promise((resolve) => waiting.push(() => resolve([]))),
    );
    const next = async () => {
      await act(async () => waiting.shift()!());
      await wait(50);
    };
    return { waiting, next };
  }
  /** Opens the JSON tab from the address, and types as soon as there is an editor. */
  async function typeWhileBuilding(text: string) {
    openAddressOfJsonTab();
    const { waiting, next } = holdLoads();
    // React's own second run of each effect, as a changed option of the editor causes too.
    const view = render(<StrictMode>{designer({})}</StrictMode>);
    await waitFor(() => expect(waiting.length).toBeGreaterThan(0));
    while (!mounted.creator) await next();
    const first = creator();
    await typeJson(text);
    while (waiting.length > 0) await next();
    return { first, unmount: view.unmount };
  }

  it("keeps the one editor the author types in", async () => {
    // Arrange & Act
    const { first } = await typeWhileBuilding('{ "title": ');

    // Assert
    expect(creator()).toBe(first);
    expect(jsonText()).toBe('{ "title": ');
    await wait(PAST_THE_DELAY);
    expect(save).not.toHaveBeenCalled();
  });

  it("says that invalid JSON is lost when the page closes, and leaves the draft as it was", async () => {
    // Arrange
    const { unmount } = await typeWhileBuilding('{ "title": ');

    // Act
    unmount();

    // Assert
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("did not reach the server"),
      ),
    );
    expect(save).not.toHaveBeenCalled();
  });

  it("saves valid JSON when the page closes", async () => {
    // Arrange
    const { unmount } = await typeWhileBuilding(
      JSON.stringify(survey("Typed")),
    );

    // Act
    unmount();

    // Assert
    await waitFor(() => expect(savedSurveys()).toEqual([survey("Typed")]));
  });

  it("saves a survey the author empties on purpose", async () => {
    // Arrange
    const { unmount } = await typeWhileBuilding("{}");

    // Act
    unmount();

    // Assert
    await waitFor(() => expect(savedSurveys()).toEqual([{}]));
  });
});

describe("an editor whose question types load slowly", () => {
  it("is built once when its build starts again during the load", async () => {
    // Arrange
    const loads: (() => void)[] = [];
    vi.spyOn(questionLoaderModule, "loadQuestion").mockImplementation(
      () => new Promise((resolve) => loads.push(() => resolve(undefined!))),
    );
    customQuestions.push("slow");
    onTestFinished(() => void customQuestions.pop());
    const ui = (hasLogicTab: boolean) => (
      <StrictMode>
        {designer({ options: { showLogicTab: hasLogicTab } })}
      </StrictMode>
    );
    const view = render(ui(true));
    await waitFor(() => expect(loads.length).toBeGreaterThan(0));
    view.rerender(ui(false));
    await waitFor(() => expect(loads.length).toBeGreaterThan(1));

    // Act
    const [first, ...later] = loads;
    await act(async () => first());
    await wait(50);
    const isEarly = !!mounted.creator;
    await act(async () => later.forEach((load) => load()));
    await screen.findByText("Canvas");

    // Assert
    expect(isEarly).toBe(false);
    expect(loadQuestionClasses).toHaveBeenCalledOnce();
    expect(screen.queryByText("Error loading form editor")).toBeNull();
  });
});

describe("a last save that does not succeed", () => {
  const STILL_HERE = expect.stringContaining("This tab keeps them");
  const never = () => new Promise<never>(() => {});
  const letPass = (ms: number) =>
    act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
  });

  /** Edits, and leaves as the browser's own Back does. */
  async function editAndLeave() {
    const { unmount } = await open();
    await retitle("Edited");
    unmount();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
  }
  async function comeBack() {
    await editAndLeave();
    return render(designer({}));
  }
  const canvas = () => screen.findByText("Canvas");
  const titles = () => savedSurveys().map(({ title }) => title);

  it("offers a copy of the edit when it takes long", async () => {
    // Arrange
    const copies = catchDownloads();
    save.mockImplementationOnce(never);
    await comeBack();
    await screen.findByText("Finishing your last save…");
    await letPass(8_000);
    expect(screen.queryByRole("button", { name: /Download/ })).toBeNull();

    // Act
    await letPass(3_000);
    await press("Download my copy");

    // Assert
    screen.getByText("Your last save is taking longer than usual…");
    expect(JSON.parse(await copies[0].text())).toEqual(survey("Edited"));
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it.each([
    ["has no answer after a minute", never, 60_000],
    ["loses its connection", async () => Promise.reject(new Error("reset")), 0],
    [
      "is refused by a failing API",
      async () => ({ kind: "error" as const, message: "Try again." }),
      0,
    ],
  ])(
    "opens with the edit when it %s, and Retry saves it",
    async (_, fail, ms) => {
      // Arrange
      save.mockImplementationOnce(fail);
      await comeBack();

      // Act
      await letPass(ms);
      await canvas();

      // Assert
      expect(creator().survey.title).toBe("Edited");
      expect(leavingAsks()).toBe(true);
      button("Download my copy");
      expect(vi.mocked(toast.error).mock.calls).toEqual([[STILL_HERE]]);
      await press("Retry");
      await isSaved();
      expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
      expect(save).toHaveBeenCalledTimes(2);
      await waitFor(() => expect(leavingAsks()).toBe(false));
    },
  );

  it("does not ask about the author's own save that arrives after a Retry", async () => {
    // Arrange
    const answerFirst = holdNextSave();
    await comeBack();
    await letPass(60_000);
    await canvas();
    const answerRetry = holdNextSave();
    await press("Retry");
    await retitle("Edited more");

    // Act
    await answerFirst();
    expect(leavingAsks()).toBe(true);
    await answerRetry();
    await autosave();

    // Assert
    expect(titles()).toEqual(["Edited", "Edited", "Edited more"]);
    expect(save.mock.calls.map(([, { version }]) => version)).toEqual([
      "3",
      "3",
      "4",
    ]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(creator().survey.title).toBe("Edited more");
  });

  it("counts a save that takes longer than the limit, once it is there", async () => {
    // Arrange
    save.mockImplementation(async (_, { version, jsonData }) => {
      await new Promise((resolve) => setTimeout(resolve, 70_000));
      const next = `${Number(version) + 1}`;
      return { kind: "saved", head: draftOf(next, "Edited", { jsonData }) };
    });
    await comeBack();

    // Act
    await letPass(72_000);

    // Assert
    await isSaved();
    await waitFor(() => expect(leavingAsks()).toBe(false));
  });

  it("does not take an earlier try's late failure for the answer to a Retry", async () => {
    // Arrange
    let drop = () => {};
    save.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          drop = () => reject(new Error("reset"));
        }),
    );
    await comeBack();
    await letPass(60_000);
    await canvas();
    const answerRetry = holdNextSave();
    await press("Retry");

    // Act
    await act(async () => drop());
    await answerRetry();

    // Assert
    await isSaved();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("saves once the author has signed in again and comes back", async () => {
    // Arrange
    save.mockResolvedValueOnce({ kind: "auth", message: "Signed out." });
    await editAndLeave();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(STILL_HERE));

    // Act
    render(designer({}));

    // Assert
    await isSaved();
    expect(titles()).toEqual(["Edited", "Edited"]);
  });

  it("keeps the edit when the author leaves and comes back again", async () => {
    // Arrange
    save.mockResolvedValue({ kind: "error", message: "Try again." });
    const { unmount } = await comeBack();
    await canvas();
    unmount();

    // Act
    render(<StrictMode>{designer({})}</StrictMode>);

    // Assert
    await canvas();
    await waitFor(() => expect(creator().survey.title).toBe("Edited"));
    button("Retry");
  });

  it("asks which draft to keep when someone else saved meanwhile", async () => {
    // Arrange
    save.mockRejectedValueOnce(new Error("reset"));
    await comeBack();
    await canvas();
    save.mockResolvedValueOnce({ kind: "stale", head: draftOf("9", "Theirs") });

    // Act
    await press("Retry");
    await conflictDialog();
    await press("Save my version");

    // Assert
    await isSaved();
    expect(titles().at(-1)).toBe("Edited");
    expect(save.mock.lastCall![1].version).toBe("9");
  });

  it("asks before the tab closes, on any page, until the edit is saved", async () => {
    // Arrange
    save.mockRejectedValueOnce(new Error("reset"));

    // Act
    await editAndLeave();

    // Assert
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(STILL_HERE));
    expect(leavingAsks()).toBe(true);
    await letPass(6_000);
    expect(titles()).toEqual(["Edited", "Edited"]);
    expect(leavingAsks()).toBe(false);
    await open();
    expect(creator().survey.title).toBe("Edited");
    await retitle("Next");
    await autosave();
    expect(save.mock.lastCall![1].version).toBe("4");
  });

  it("asks before the tab closes while it still runs, also on the waiting screen", async () => {
    // Arrange
    const answer = holdNextSave();
    await comeBack();
    await screen.findByText("Finishing your last save…");

    // Act & Assert
    expect(leavingAsks()).toBe(true);
    await answer();
    await canvas();
    expect(leavingAsks()).toBe(false);
  });
});

describe("a tab opened from the address before the draft arrives", () => {
  const TABS = ["json", "theme", "logic", "translation", "preview"] as const;
  /** The Theme tab sets hundreds of CSS variables, which jsdom does slowly: over 10 s with coverage on. */
  const SLOWEST_MS = 60_000;
  let running: Promise<void> | undefined;
  /**
   * Vitest does not stop a test that timed out. Its `act` calls would run into the next test, after
   * which React renders nothing in any later one, so the next test waits for its end.
   */
  const endsBeforeNext =
    (test: (tab: string) => Promise<void>) => (tab: string) =>
      (running = test(tab));
  afterEach(() => running?.catch(() => undefined), SLOWEST_MS);
  /** The page is loaded with this tab in its address. */
  function openAddress(tab: string) {
    searchParams.set("tab", tab);
    globalThis.history.replaceState(null, "", `/forms/42/design?tab=${tab}`);
    onTestFinished(() => {
      searchParams.delete("tab");
      globalThis.history.replaceState(null, "", "/");
    });
  }
  const openTab = () => canonicalizeCreatorTabId(creator().activeTab);

  it.each(TABS)(
    "stays on %s, shows the draft and saves nothing by itself",
    endsBeforeNext(async (tab) => {
      // Arrange
      const answer = holdNextSave();
      const { unmount } = await open();
      await retitle("Edited");
      unmount();
      await waitFor(() => expect(save).toHaveBeenCalledOnce());
      openAddress(tab);
      const second = render(designer({}));
      await screen.findByText("Finishing your last save…");
      await wait(100);

      // Act
      await answer();
      await screen.findByText("Canvas");
      await wait(PAST_THE_DELAY);
      const { title } = creator().survey;
      const shown = openTab();
      const address = globalThis.location.search;
      const text = tab === "json" && JSON.parse(jsonText());
      second.unmount();
      await wait(100);

      // Assert
      expect(shown).toBe(tab);
      expect(address).toBe(`?tab=${tab}`);
      expect(title).toBe("Edited");
      if (tab === "json") expect(text).toEqual(survey("Edited"));
      expect(save).toHaveBeenCalledOnce();
      expect(toast.error).not.toHaveBeenCalled();
    }),
    SLOWEST_MS,
  );

  it.each(TABS)(
    "shows no editor to type in until it has the draft, then opens %s",
    endsBeforeNext(async (tab) => {
      // Arrange
      openAddress(tab);
      const nothingLoaded = { json: null };
      const connect = vi.fn((canvas: SurveyCreatorModel) => {
        showSurvey(canvas, survey("Draft"));
        return vi.fn();
      });
      const editor = (autosave: object) => (
        <DesignSurveyProvider>
          <TooltipProvider>
            <FormEditor
              formId="42"
              formName="Survey"
              loaded={nothingLoaded}
              autosave={autosave}
            />
          </TooltipProvider>
        </DesignSurveyProvider>
      );
      const { rerender } = render(editor({}));
      await wait(300);
      const isEarly = !!screen.queryByText("Canvas");

      // Act
      rerender(editor({ connect }));
      await screen.findByText("Canvas");
      await waitFor(() => expect(openTab()).toBe(tab));

      // Assert
      expect(isEarly).toBe(false);
      expect(connect).toHaveBeenCalledOnce();
      expect(globalThis.location.search).toBe(`?tab=${tab}`);
      expect(creator().survey.title).toBe("Draft");
    }),
    SLOWEST_MS,
  );
});

describe("leaving", () => {
  const back = () => press("Back to Overview");
  const confirm = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("confirm", confirm);
    confirm.mockReturnValue(false);
  });
  const failSaves = () =>
    save.mockResolvedValue({ kind: "error", message: "No." });

  it("saves the last edit before Back leaves, without asking", async () => {
    // Arrange
    await open();
    await retitle("Edited");

    // Act
    await back();

    // Assert
    await waitFor(() => expect(push).toHaveBeenCalledWith("/forms/42"));
    expect(savedSurveys()).toEqual([survey("Edited")]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "asks before Back loses an edit that could not be saved (leave: %s)",
    async (isYes) => {
      // Arrange
      failSaves();
      confirm.mockReturnValue(isYes);
      await open();
      await retitle("Edited");

      // Act
      await back();

      // Assert
      await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
      expect(push).toHaveBeenCalledTimes(isYes ? 1 : 0);
    },
  );

  it("asks when the server does not answer in time", async () => {
    // Arrange
    save.mockReturnValue(new Promise(() => {}));
    await open();
    await retitle("Edited");

    // Act
    await back();

    // Assert
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(push).not.toHaveBeenCalled();
  });

  describe("while Publish waits for its start", () => {
    const starting =
      "Publishing is still starting. If you leave now, the form may not go live. Are you sure you want to leave?";
    /** Everything is saved, and the API does not answer the start. */
    async function publishUnanswered(props: Props = {}) {
      await open(props);
      let answer = () => {};
      start.mockReturnValueOnce(
        new Promise((resolve) => {
          answer = () => resolve({ kind: "run", run: publication({}) });
        }),
      );
      await publish();
      await closePublish();
      return () => act(async () => answer());
    }
    const linkTo = (href: string) => {
      const link = document.body.appendChild(document.createElement("a"));
      link.href = href;
      const followed = vi.fn((event: Event) => event.preventDefault());
      link.addEventListener("click", followed);
      onTestFinished(() => link.remove());
      return { link, followed };
    };

    it.each<[string, Props]>([
      ["an editor", {}],
      ["someone who may only publish", { canEdit: false }],
    ])("asks %s about that and not about unsaved changes", async (_, props) => {
      // Arrange
      await publishUnanswered(props);

      // Act
      await back();

      // Assert
      await waitFor(
        () => expect(confirm).toHaveBeenCalledExactlyOnceWith(starting),
        { timeout: 7000 },
      );
      expect(push).not.toHaveBeenCalled();
    });

    it("asks the same for a link", async () => {
      // Arrange
      await publishUnanswered();
      const { link, followed } = linkTo("/data-lists");

      // Act
      act(() => link.click());

      // Assert
      await waitFor(
        () => expect(confirm).toHaveBeenCalledExactlyOnceWith(starting),
        { timeout: 7000 },
      );
      expect(followed).not.toHaveBeenCalled();
    });

    it("follows the link without asking once it has started", async () => {
      // Arrange
      const answer = await publishUnanswered();
      const { link, followed } = linkTo("/data-lists");

      // Act
      act(() => link.click());
      await answer();

      // Assert
      await waitFor(() => expect(followed).toHaveBeenCalledOnce());
      expect(confirm).not.toHaveBeenCalled();
    });

    it("asks before the tab is closed, until it has started", async () => {
      // Arrange
      const answer = await publishUnanswered();

      // Act
      const asked = leavingAsks();
      await answer();

      // Assert
      expect(asked).toBe(true);
      await waitFor(() => expect(leavingAsks()).toBe(false));
    });

    it("says that the form may not be live when the designer is left anyway", async () => {
      // Arrange
      let answer = () => {};
      const { unmount } = await open();
      start.mockReturnValueOnce(
        new Promise((resolve) => {
          answer = () => resolve({ kind: "run", run: publication({}) });
        }),
      );
      await publish();

      // Act
      unmount();

      // Assert
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        "You left before publishing started, so the form may not be live. Open it again to check.",
      );
      await act(async () => answer());
    });

    it("says nothing when the designer is left after it has started", async () => {
      // Arrange
      const { unmount } = await open();
      await publish();

      // Act
      unmount();

      // Assert
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("asks when Publish is confirmed while the last edit is still sent", async () => {
      // Arrange
      await open();
      const answerSave = holdNextSave();
      await retitle("Edited");
      let answer = () => {};
      start.mockReturnValueOnce(
        new Promise((resolve) => {
          answer = () => resolve({ kind: "run", run: publication({}) });
        }),
      );

      // Act
      await back();
      await publish();
      await answerSave();

      // Assert
      await waitFor(
        () => expect(confirm).toHaveBeenCalledExactlyOnceWith(starting),
        { timeout: 7000 },
      );
      expect(push).not.toHaveBeenCalled();
      await act(async () => answer());
    });

    it("names an edit that cannot be saved and was made after Back", async () => {
      // Arrange
      await publishUnanswered();

      // Act
      await back();
      vi.spyOn(definitionSource(creator())!, "wholeSurvey").mockImplementation(
        () => {
          throw new Error("ambiguous");
        },
      );
      await retitle("Mine");

      // Assert
      await waitFor(
        () =>
          expect(confirm).toHaveBeenCalledExactlyOnceWith(
            expect.stringMatching(/still starting.*There are unsaved changes/),
          ),
        { timeout: 7000 },
      );
    });

    it("names an edit that cannot be saved too", async () => {
      // Arrange
      await publishUnanswered();
      vi.spyOn(definitionSource(creator())!, "wholeSurvey").mockImplementation(
        () => {
          throw new Error("ambiguous");
        },
      );
      await retitle("Mine");

      // Act
      await back();

      // Assert
      await waitFor(
        () =>
          expect(confirm).toHaveBeenCalledExactlyOnceWith(
            expect.stringMatching(/still starting.*There are unsaved changes/),
          ),
        { timeout: 7000 },
      );
    });

    it("names both when an edit is held too", async () => {
      // Arrange
      const answer = await publishUnanswered();
      await retitle("Later");

      // Act
      await back();

      // Assert
      await waitFor(
        () =>
          expect(confirm).toHaveBeenCalledExactlyOnceWith(
            "Publishing is still starting. If you leave now, the form may not go live. There are unsaved changes. Are you sure you want to leave?",
          ),
        { timeout: 7000 },
      );
      await answer();
      await waitFor(() => expect(savedSurveys()).toEqual([survey("Later")]));
    });
  });

  it("saves the last edit before a link in the Hub is followed", async () => {
    // Arrange
    await open();
    const link = document.body.appendChild(document.createElement("a"));
    link.href = "/data-lists";
    const followed = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener("click", followed);
    await retitle("Edited");

    // Act
    link.click();
    expect(followed).not.toHaveBeenCalled();

    // Assert
    await waitFor(() => expect(followed).toHaveBeenCalledOnce());
    expect(savedSurveys()).toEqual([survey("Edited")]);
    expect(confirm).not.toHaveBeenCalled();
    link.remove();
  });

  it("sends the last edit when the page closes without asking, and says when it is not saved", async () => {
    // Arrange
    failSaves();
    const { unmount } = await open();
    await retitle("Edited");

    // Act: the browser's own Back cannot be held.
    unmount();

    // Assert
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("not saved yet"),
      ),
    );
    expect(savedSurveys()).toEqual([survey("Edited")]);
  });

  it("sends the JSON tab's text when the page closes without asking", async () => {
    // Arrange
    const { unmount } = await open();
    await typeJson(JSON.stringify(survey("Typed")));

    // Act
    unmount();

    // Assert
    await waitFor(() => expect(savedSurveys()).toEqual([survey("Typed")]));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("sends the JSON tab's text after an image conversion too, with what Creator does not know", async () => {
    // Arrange
    const known = { type: "text", name: "q" };
    const whole = (title: string, element: object) => ({
      title,
      pages: [{ name: "p", elements: [element] }],
    });
    const { unmount } = await open();
    definitionSource(creator())!.recordConversion(
      whole("Draft", { ...known, hint: "unknown" }),
      creator().JSON,
    );
    await typeJson(JSON.stringify(whole("Typed", known)));

    // Act
    unmount();

    // Assert
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(savedSurveys().at(-1)).toEqual(
      whole("Typed", { ...known, hint: "unknown" }),
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    ["", false],
    [" after an image conversion", true],
  ])(
    "sends JSON typed in the very moment the page closes%s",
    async (_, isConverted) => {
      // Arrange
      const { unmount } = await open();
      if (isConverted)
        definitionSource(creator())!.recordConversion(
          survey("Draft"),
          creator().JSON,
        );
      await openJsonTab();
      const { model } = creator().getPlugin<TabJsonEditorBasePlugin>(
        SURVEY_CREATOR_BUILT_IN_TAB.json,
      );

      // Act
      await act(async () => {
        model.text = JSON.stringify(survey("Typed"));
        // Noticed, as typing is, but not rendered yet.
        await Promise.resolve();
        unmount();
      });

      // Assert
      await waitFor(() => expect(save).toHaveBeenCalled());
      expect(savedSurveys().at(-1)).toEqual(survey("Typed"));
      expect(toast.error).not.toHaveBeenCalled();
    },
  );

  it("says that invalid JSON is lost when the page closes without asking", async () => {
    // Arrange
    const { unmount } = await open();
    await typeJson('{ "title": ');

    // Act
    unmount();

    // Assert
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("did not reach the server"),
      ),
    );
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid JSON was typed", async () => typeJson('{ "title": ')],
    [
      "the theme was changed",
      (refresh: () => void) => {
        theme("9");
        refresh();
      },
    ],
  ])("asks when %s while Back was saving", async (_, change) => {
    // Arrange
    let answer = () => {};
    save.mockImplementationOnce(
      (_, { jsonData }) =>
        new Promise((resolve) => {
          answer = () =>
            resolve({
              kind: "saved",
              head: draftOf("4", "Edited", { jsonData }),
            });
        }),
    );
    const { refresh } = await open();
    await retitle("Edited");
    await back();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    await act(async () => change(() => refresh({ formName: "Renamed" })));

    // Act
    await act(async () => answer());

    // Assert
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(push).not.toHaveBeenCalled();
  });

  it("says that JSON typed while the author had to choose a draft is lost", async () => {
    // Arrange
    const { unmount } = await open();
    start.mockResolvedValue({ kind: "stale", head: draftOf("9", "Theirs") });
    await publish();
    await conflictDialog();
    await typeJson(JSON.stringify(survey("Typed")));

    // Act
    unmount();

    // Assert
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("did not reach the server"),
      ),
    );
    expect(save).not.toHaveBeenCalled();
  });

  it("asks when an edit made while Back was saving is not saved", async () => {
    // Arrange
    let answer = () => {};
    save
      .mockImplementationOnce(
        (_, { jsonData }) =>
          new Promise((resolve) => {
            answer = () =>
              resolve({
                kind: "saved",
                head: draftOf("4", "Edited", { jsonData }),
              });
          }),
      )
      .mockResolvedValue({ kind: "error", message: "No." });
    await open();
    await retitle("Edited");
    await back();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    await retitle("Too late");

    // Act
    await act(async () => answer());

    // Assert
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(push).not.toHaveBeenCalled();
  });
});

describe("a draft saved elsewhere", () => {
  const theirs = draftOf("9", "Theirs");

  it("meets the same choice after an image edit, which saves the whole survey", async () => {
    // Arrange
    const image = (width: number) =>
      `<img src="https://example.invalid/a.png" width="${width}">`;
    const question = { type: "text", name: "q", hint: "unknown" };
    const whole = (width: number) => ({
      pages: [{ name: "p", elements: [{ ...question, title: image(width) }] }],
    });
    await open({ draft: { ...opened, jsonData: JSON.stringify(whole(10)) } });
    save.mockResolvedValueOnce({ kind: "stale", head: theirs });
    await act(async () => {
      creator().survey.getQuestionByName("q").title = image(20);
    });
    await sendNow();
    await conflictDialog();

    // Act
    await press("Save my version");

    // Assert
    await isSaved();
    const sent = save.mock.calls
      .filter(([by]) => by.scope === scope)
      .map(([, { version, jsonData }]) => [version, JSON.parse(jsonData)]);
    expect(sent).toEqual([
      ["3", whole(20)],
      ["9", whole(20)],
    ]);
  });

  it("saves what is on screen when an edit was undone while the author chose", async () => {
    // Arrange
    const image = `<img src="https://example.invalid/a.png" width="20">`;
    await open();
    await meetConflict(() =>
      act(async () => {
        creator().survey.getQuestionByName("q").title = image;
      }),
    );
    await retitle("Undone");
    await act(async () => creator().undo());
    expect(creator().survey.title).toBe("Draft");

    // Act
    await press("Save my version");

    // Assert
    await isSaved();
    expect(savedSurveys().at(-1)).toMatchObject({
      title: "Draft",
      pages: [{ elements: [{ title: image }] }],
    });
  });

  async function meetConflict(edit = () => retitle("Mine")) {
    save.mockResolvedValueOnce({ kind: "stale", head: theirs });
    await edit();
    await sendNow();
    await conflictDialog();
  }
  const isCanvasInert = () =>
    document.getElementById("creator")!.hasAttribute("inert");

  it("keeps the edits on screen and pauses editing until the author decides", async () => {
    // Arrange
    await open();
    await meetConflict();

    // Act
    await press("Decide later");

    // Assert
    expect(screen.queryByRole("alertdialog")).toBeNull();
    screen.getByText(/^Changed elsewhere\. Editing paused/);
    expect(isCanvasInert()).toBe(true);
    expect(leavingAsks()).toBe(true);
    expect(creator().survey.title).toBe("Mine");
    await sendNow();
    expect(save).toHaveBeenCalledOnce();
    await press("Review");
    await conflictDialog();
  });

  it("closes the changes when a publish closed out of sight fails", async () => {
    // Arrange
    await open({ draft: draftOf("1", "Draft", { activeNumber: 2 }) });
    let fail = () => {};
    start.mockReturnValueOnce(
      new Promise((resolve) => {
        fail = () => resolve({ kind: "failed", message: "No." });
      }),
    );
    await publish();
    await closePublish();
    await openDraftMenu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: /View changes/ }));
    });
    await screen.findByRole("dialog", { name: "Changes" });

    // Act
    await act(async () => fail());

    // Assert: one dialog, the publish one, with focus in it. A covered one is hidden, not gone.
    const [dialog, ...stacked] = screen.getAllByRole("dialog", {
      hidden: true,
    });
    expect(stacked).toEqual([]);
    expect(dialog.textContent).toContain("No.");
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("holds the assistant's answer until the changes are closed", async () => {
    // Arrange
    assistant();
    const view = await open({
      draft: draftOf("1", "Draft", { activeNumber: 2 }),
    });
    await ask("Add a page");
    await openDraftMenu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: /View changes/ }));
    });
    const changes = await screen.findByRole("dialog", { name: "Changes" });
    assistant(survey("Answer"));

    // Act
    await act(async () => view.refresh({}));

    // Assert
    expect(creator().survey.title).toBe("Draft");
    await act(async () => {
      fireEvent.keyDown(changes, { key: "Escape" });
    });
    expect(creator().survey.title).toBe("Answer");
  });

  it("holds an answer that arrives as the changes open", async () => {
    // Arrange
    assistant();
    const view = await open({
      draft: draftOf("1", "Draft", { activeNumber: 2 }),
    });
    await ask("Add a page");
    await openDraftMenu();
    assistant(survey("Answer"));

    // Act: one commit opens the changes and delivers the answer.
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: /View changes/ }));
      view.refresh({});
    });

    // Assert
    expect(creator().survey.title).toBe("Draft");
  });

  it("closes the changes it was showing", async () => {
    // Arrange
    await open({ draft: draftOf("1", "Draft", { activeNumber: 2 }) });
    await openDraftMenu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: /View changes/ }));
    });
    await screen.findByRole("dialog", { name: "Changes" });

    // Act
    await meetConflict();

    // Assert: by its text, since a covered dialog is hidden from queries by role and name.
    expect(screen.queryByText(/would change for respondents/)).toBeNull();
  });

  it("takes what someone else saved while the changes are open", async () => {
    // Arrange
    await open({ draft: draftOf("1", "Draft", { activeNumber: 2 }) });
    await openDraftMenu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: /View changes/ }));
    });
    await screen.findByRole("dialog", { name: "Changes" });
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("9", "Theirs", { activeNumber: 2 })),
    );

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    await waitFor(() => expect(creator().survey.title).toBe("Theirs"));
    screen.getByRole("dialog", { name: "Changes" });
  });

  it("asks again when the author publishes before deciding", async () => {
    // Arrange
    await open();
    await meetConflict();
    await press("Decide later");

    // Act
    await publish();

    // Assert
    await conflictDialog();
    expect(start).not.toHaveBeenCalled();
  });

  it("saves a value that reached the canvas only once the dialog was open", async () => {
    // Arrange
    await open();
    await meetConflict();
    await retitle("Typed as it opened");

    // Act
    await press("Save my version");

    // Assert
    await isSaved();
    expect(savedSurveys().at(-1)).toEqual(survey("Typed as it opened"));
    expect(save.mock.lastCall![1].version).toBe("9");
    expect(creator().survey.title).toBe("Typed as it opened");
    await waitFor(() => expect(leavingAsks()).toBe(false));
  });

  it("shows a last change that came as editing paused after leaving and coming back, and saves the next edit on top", async () => {
    // Arrange
    const { unmount } = await open();
    await meetConflict(() => retitle("Edited"));
    await retitle("Edited last");
    unmount();
    render(designer({}));
    await conflictDialog();
    await waitFor(() => expect(creator().survey.title).toBe("Edited last"));

    // Act
    await press("Save my version");
    await isSaved();
    const kept = creator().survey.title;
    await act(async () => {
      creator().survey.getQuestionByName("q").title = "Next";
    });
    await autosave();

    // Assert
    expect(kept).toBe("Edited last");
    expect(savedSurveys().at(-2)).toEqual(survey("Edited last"));
    expect(save.mock.calls.at(-2)![1].version).toBe("9");
    expect(savedSurveys().at(-1)).toMatchObject({
      title: "Edited last",
      pages: [{ elements: [{ name: "q", title: "Next" }] }],
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  describe("that Publish finds, with nothing left to save", () => {
    const STILL_HERE = expect.stringContaining("This tab keeps them");
    async function publishMeetsConflict() {
      const { unmount } = await open();
      start.mockResolvedValueOnce({ kind: "stale", head: theirs });
      await publish();
      await conflictDialog();
      return async () => {
        unmount();
        await wait(0);
      };
    }
    async function comeBackToChange() {
      const leave = await publishMeetsConflict();
      await retitle("Edited last");
      await leave();
      expect(vi.mocked(toast.error).mock.calls).toEqual([[STILL_HERE]]);
      expect(leavingAsks()).toBe(true);
      render(designer({}));
      await conflictDialog();
      await waitFor(() => expect(creator().survey.title).toBe("Edited last"));
    }

    it("keeps a last change in the tab, and my version saves it", async () => {
      // Arrange
      await comeBackToChange();

      // Act
      await press("Save my version");

      // Assert
      await isSaved();
      expect(savedSurveys().at(-1)).toEqual(survey("Edited last"));
      expect(creator().survey.title).toBe("Edited last");
    });

    it.each(["Save my version", "Load the saved draft"])(
      "leaves nothing behind in the tab after %s",
      async (choice) => {
        // Arrange
        await comeBackToChange();
        await press(choice);
        await isSaved();

        // Act
        cleanup();
        await wait(0);

        // Assert
        expect(earlierSave(scope)).toBeUndefined();
        expect(leavingAsks()).toBe(false);
      },
    );

    it("keeps nothing when the last change was undone", async () => {
      // Arrange
      const leave = await publishMeetsConflict();
      await retitle("Edited last");
      await retitle("Draft");

      // Act
      await leave();

      // Assert
      expect(toast.error).not.toHaveBeenCalled();
      expect(earlierSave(scope)).toBeUndefined();
      expect(leavingAsks()).toBe(false);
    });
  });

  it("saves JSON typed as the dialog opened once the author keeps it", async () => {
    // Arrange
    await open();
    let answer = () => {};
    save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ kind: "stale", head: theirs });
        }),
    );
    await typeJson(JSON.stringify(survey("First")));
    await waitFor(() => expect(save).toHaveBeenCalledOnce(), { timeout: 5000 });
    await typeJson(JSON.stringify(survey("Typed as it opened")));
    await act(async () => answer());
    await conflictDialog();

    // Act
    await press("Save my version");

    // Assert
    await waitFor(
      () => expect(savedSurveys().at(-1)).toEqual(survey("Typed as it opened")),
      { timeout: 5000 },
    );
    expect(save.mock.calls[1][1].version).toBe("9");
  });

  it("offers no version to save where the browser cannot save one", async () => {
    // Arrange
    vi.stubGlobal("crypto", { randomUUID: () => "id" });
    start.mockResolvedValue({ kind: "stale", head: theirs });
    await open();

    // Act
    await publish();

    // Assert
    await conflictDialog();
    expect(
      screen.queryByRole("button", { name: "Save my version" }),
    ).toBeNull();
    await press("Load the saved draft");
    await waitFor(() => expect(creator().survey.title).toBe("Theirs"));
  });

  it("replaces exactly the version the dialog was about", async () => {
    // Arrange
    await open();
    await meetConflict();

    // Act
    await press("Save my version");

    // Assert
    await isSaved();
    expect(save.mock.lastCall![1].version).toBe("9");
    expect(savedSurveys()[1]).toEqual(survey("Mine"));
    await waitFor(() => expect(leavingAsks()).toBe(false));
    expect(isCanvasInert()).toBe(false);
  });

  it("says when each of the two was last changed", async () => {
    // Arrange
    await open();
    save.mockResolvedValueOnce({
      kind: "stale",
      head: { ...theirs, lastModifiedAt: "2020-03-04T10:00:00Z" },
    });
    await retitle("Mine");

    // Act
    await sendNow();

    // Assert
    const dialog = await conflictDialog();
    expect(dialog.textContent).toMatch(/Your version is from \d{1,2}:\d\d/);
    expect(dialog.textContent).toMatch(/The saved draft is from .*2020/);
  });

  it("loads the saved draft over the canvas, and saves on top of it", async () => {
    // Arrange
    await open();
    await meetConflict();

    // Act
    await press("Load the saved draft");

    // Assert
    await isSaved();
    expect(creator().survey.title).toBe("Theirs");
    await waitFor(() => expect(leavingAsks()).toBe(false));
    await retitle("Next");
    await autosave();
    expect(save.mock.lastCall![1].version).toBe("9");
    expect(savedSurveys()[1]).toEqual(survey("Next"));
  });

  it("says so when the canvas cannot show the saved draft, and keeps the choice", async () => {
    // Arrange
    await open();
    await meetConflict();
    const fails = vi.spyOn(creator(), "JSON", "set").mockImplementation(() => {
      throw new Error("the Creator failed");
    });

    // Act
    await press("Load the saved draft");

    // Assert
    const dialog = await conflictDialog();
    await within(dialog).findByText(/could not be shown here/);
    fails.mockRestore();
    await press("Save my version");
    await isSaved();
    expect(savedSurveys().at(-1)).toEqual(survey("Mine"));
  });

  it("does not save the JSON tab's old text over the draft the author chose", async () => {
    // Arrange
    await open();
    save.mockResolvedValueOnce({ kind: "stale", head: theirs });
    await typeJson(JSON.stringify(survey("Typed")));
    await conflictDialog();

    // Act
    await press("Load the saved draft");

    // Assert
    await isSaved();
    expect(creator().JSON).toEqual(survey("Theirs"));
    await waitFor(() => expect(leavingAsks()).toBe(false));
    expect(save).toHaveBeenCalledOnce();
    await retitle("Next");
    await autosave();
    expect(savedSurveys()[1]).toEqual(survey("Next"));
  });

  it("sends a save whose reply was lost again before the edits made since", async () => {
    // Arrange
    await open();
    await retitle("Mine");
    save.mockRejectedValueOnce(new Error("timeout"));
    await sendNow();
    await screen.findByText(/^Not saved yet/);
    await retitle("Mine, continued");

    // Act
    await autosave();

    // Assert
    expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
    expect(savedSurveys()[2]).toEqual(survey("Mine, continued"));
    expect(save.mock.lastCall![1].version).toBe("4");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("what goes live is what the author confirmed", () => {
  const confirmation = () =>
    screen.queryByRole("dialog", { name: "Publish this form?" });

  /** Confirms "Confirmed", closes the dialog while it saves, and edits on until after the autosave's pause. */
  async function editWhilePublishSaves() {
    const view = await open();
    const answer = holdNextSave();
    await retitle("Confirmed");
    await publish();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    await closePublish();
    await retitle("Later");
    await wait(PAST_THE_DELAY);
    return { ...view, answer };
  }

  it("holds a later edit back until the publication has started, then saves it", async () => {
    // Arrange
    const { answer } = await editWhilePublishSaves();
    let started = () => {};
    start.mockReturnValueOnce(
      new Promise((resolve) => {
        started = () => resolve({ kind: "run", run: publication({}) });
      }),
    );

    // Act
    await answer();
    await waitFor(() => expect(start).toHaveBeenCalledOnce());
    await wait(PAST_THE_DELAY);

    // Assert
    expect(start.mock.lastCall![1].version).toBe("4");
    expect(savedSurveys()).toEqual([survey("Confirmed")]);
    await act(async () => started());
    await waitFor(() =>
      expect(savedSurveys()).toEqual([survey("Confirmed"), survey("Later")]),
    );
    expect(start).toHaveBeenCalledOnce();
  });

  it("does not take a draft that someone else saved while the confirmed one is being saved", async () => {
    // Arrange
    await open();
    await retitle("Confirmed");
    await autosave();
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("9", "Theirs")),
    );
    const answer = holdNextSave();
    await retitle("Confirmed again");
    await publish();
    await closePublish();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await answer();

    // Assert
    await waitFor(() => expect(start).toHaveBeenCalledOnce());
    expect(start.mock.lastCall![1].version).toBe("5");
  });

  it.each([
    ["the canvas is as the assistant saw it", false],
    ["the author edited since", true],
  ])(
    "offers a held answer only once the author chose a draft, when %s",
    async (_, isEdited) => {
      // Arrange
      assistant();
      const view = await open();
      if (!isEdited) await retitle("Mine");
      await ask("Add a page");
      if (isEdited) await retitle("Mine");
      await press("Publish");
      assistant(survey("Answer"));
      await act(async () => view.refresh({}));
      save.mockResolvedValueOnce({
        kind: "stale",
        head: draftOf("9", "Theirs"),
      });

      // Act
      await sendNow();
      await conflictDialog();

      // Assert
      const question = {
        name: "Replace your edits with the assistant's version?",
      };
      expect(screen.queryByRole("alertdialog", question)).toBeNull();
      expect(toast.error).not.toHaveBeenCalled();
      await press("Load the saved draft");
      await screen.findByRole("alertdialog", question);
      expect(creator().survey.title).toBe("Theirs");
    },
  );

  it("does not send a refused save again by itself, and keeps its reason", async () => {
    // Arrange
    await open();
    await retitle("Mine");
    save.mockResolvedValue({ kind: "error", message: "Down." });

    // Act
    await publish();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await wait(300);

    // Assert
    expect(save).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
  });

  it("saves the later edit when the save before the publish fails", async () => {
    // Arrange
    await open();
    await retitle("Confirmed");
    save.mockResolvedValueOnce({ kind: "error", message: "Down." });

    // Act
    await publish();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await retitle("Later");

    // Assert
    await waitFor(() => expect(savedSurveys().at(-1)).toEqual(survey("Later")));
    expect(start).not.toHaveBeenCalled();
  });

  /** The next publication ends with `run` only when `end` is called. */
  async function publishedRun(run: FormPublication) {
    const view = await open();
    let end = () => {};
    vi.mocked(readPublicationAction).mockReturnValueOnce(
      new Promise((resolve) => {
        end = () => resolve({ kind: "run", run });
      }),
    );
    return { ...view, end: () => act(async () => end()) };
  }
  const isFollowed = () =>
    waitFor(() => expect(readPublicationAction).toHaveBeenCalled(), {
      timeout: 6000,
    });
  /** The button asks, and only the answer publishes `version`. */
  async function asksBeforePublishing(name: string, version: string) {
    await press(name);
    expect(confirmation()).toBeTruthy();
    expect(start).toHaveBeenCalledOnce();
    await press("Publish");
    await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
    expect(start.mock.lastCall![1].version).toBe(version);
  }

  it("asks before Check again publishes a draft that someone else saved", async () => {
    // Arrange
    const { end } = await publishedRun(refused(finding("a")));
    await publish();
    await closePublish();
    await isFollowed();
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("9", "Theirs")),
    );
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(creator().survey.title).toBe("Theirs"));

    // Act
    await end();

    // Assert
    await screen.findByText("Review before publishing");
    screen.getByText(/^The draft has changed since this check\./);
    expect(screen.queryByText(/goes live if nothing/)).toBeNull();
    await asksBeforePublishing("Check again", "9");
  });

  it("asks before Check again publishes a held answer of the assistant", async () => {
    // Arrange
    assistant();
    const { end, refresh } = await publishedRun(refused(finding("a")));
    await ask("Add a page");
    await publish();
    assistant(survey("Answer"));
    await act(async () => refresh({}));
    await closePublish();
    expect(creator().survey.title).toBe("Answer");
    await isFollowed();
    await waitFor(() => expect(savedSurveys()).toEqual([survey("Answer")]));

    // Act
    await end();

    // Assert
    await screen.findByText("Review before publishing");
    await asksBeforePublishing("Check again", "4");
  });

  it("asks before Publish makes a later edit live after another publication", async () => {
    // Arrange
    const { end } = await publishedRun(live({ draftVersion: "2" }));
    start.mockResolvedValueOnce({ kind: "running", id: "76" });
    await publish();
    await closePublish();
    await isFollowed();
    await retitle("Later");
    await autosave();

    // Act
    await end();

    // Assert
    await screen.findByText("Your draft is not published yet");
    await asksBeforePublishing("Publish", "4");
  });

  it("does not take a second click or a held Enter as the answer to its question", async () => {
    // Arrange
    const { end } = await publishedRun(live({ draftVersion: "2" }));
    start.mockResolvedValueOnce({ kind: "running", id: "76" });
    await publish();
    await closePublish();
    await isFollowed();
    await retitle("Later");
    await autosave();
    await end();
    await screen.findByText("Your draft is not published yet");
    const clicked = button("Publish");
    clicked.focus();

    // Act
    await press("Publish");
    await act(async () => {
      fireEvent.click(clicked);
    });

    // Assert
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Publish this form?" }),
    );
    expect(start).toHaveBeenCalledOnce();
  });

  it("publishes the same draft after another publication without asking again", async () => {
    // Arrange
    const { end } = await publishedRun(live({ draftVersion: "2" }));
    start.mockResolvedValueOnce({ kind: "running", id: "76" });
    await publish();
    await isFollowed();
    await end();
    await screen.findByText("Your draft is not published yet");

    // Act
    await press("Publish");

    // Assert
    await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
    expect(start.mock.lastCall![1].version).toBe("3");
  });

  it("asks again after a publish that stopped for an unknown reason", async () => {
    // Arrange
    await open();
    start.mockResolvedValueOnce(undefined as never);
    await publish();
    await screen.findByText(
      /^Publishing did not finish/,
      {},
      { timeout: 5000 },
    );

    // Act
    await press("Try again");

    // Assert
    expect(confirmation()).toBeTruthy();
    expect(start).toHaveBeenCalledOnce();
  });

  it("says that a held edit waits for Publish, and offers a copy", async () => {
    // Arrange
    const { answer } = await editWhilePublishSaves();

    // Assert
    screen.getByText("Waiting for Publish to start");
    button("Download my copy");
    expect(screen.queryByText("Saving…")).toBeNull();
    await answer();
    await isSaved();
    expect(screen.queryByText("Waiting for Publish to start")).toBeNull();
  });

  it("holds an edit back while the accepted warnings are published", async () => {
    // Arrange
    await open();
    publishEndsWith(refused(finding("a")));
    await publish();
    await screen.findByText("Review before publishing");
    fireEvent.click(screen.getByRole("checkbox"));
    let started = () => {};
    start.mockReturnValueOnce(
      new Promise((resolve) => {
        started = () => resolve({ kind: "run", run: publication({}) });
      }),
    );
    await press("Publish anyway");
    await closePublish();

    // Act
    await retitle("Later");
    await wait(PAST_THE_DELAY);

    // Assert
    expect(save).not.toHaveBeenCalled();
    await act(async () => started());
    await waitFor(() => expect(savedSurveys()).toEqual([survey("Later")]));
  });

  it("lets Back wait for the publication to start, save the later edit and leave without asking", async () => {
    // Arrange
    const { answer } = await editWhilePublishSaves();

    // Act
    await press("Back to Overview");
    expect(push).not.toHaveBeenCalled();
    await answer();

    // Assert
    await waitFor(() => expect(push).toHaveBeenCalledWith("/forms/42"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(start.mock.lastCall![1].version).toBe("4");
    expect(savedSurveys()).toEqual([survey("Confirmed"), survey("Later")]);
  });

  it("keeps saying that the form was not published when the draft changed elsewhere", async () => {
    // Arrange
    await open();
    start.mockResolvedValue({ kind: "failed", message: "Broken." });
    await publish();
    await screen.findByText("The form was not published");
    save.mockResolvedValueOnce({ kind: "stale", head: draftOf("9", "Theirs") });
    await retitle("Mine");

    // Act
    await sendNow();
    await conflictDialog();
    await press("Load the saved draft");

    // Assert
    await waitFor(() => expect(creator().survey.title).toBe("Theirs"));
    screen.getByText("The form was not published");
    await press("Try again");
    expect(confirmation()).toBeTruthy();
    expect(start).toHaveBeenCalledOnce();
  });

  it("still saves the later edit when the page closes, and publishes nothing", async () => {
    // Arrange
    const { answer, unmount } = await editWhilePublishSaves();

    // Act
    unmount();
    await answer();

    // Assert
    await waitFor(() =>
      expect(savedSurveys()).toEqual([survey("Confirmed"), survey("Later")]),
    );
    expect(start).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^You left before publishing started/),
    );
  });

  it("closes the confirmation when the draft turns out to have changed elsewhere", async () => {
    // Arrange
    await open();
    await retitle("Mine");
    await press("Publish");
    expect(confirmation()).toBeTruthy();
    save.mockResolvedValueOnce({ kind: "stale", head: draftOf("9", "Theirs") });

    // Act
    await sendNow();
    await conflictDialog();
    await press("Load the saved draft");

    // Assert
    await waitFor(() => expect(creator().survey.title).toBe("Theirs"));
    expect(confirmation()).toBeNull();
    expect(start).not.toHaveBeenCalled();
  });

  it("holds an answer of the assistant until Publish is closed", async () => {
    // Arrange
    assistant();
    const view = await open();
    await ask("Add a page");
    await press("Publish");

    // Act
    assistant(survey("Answer"));
    await act(async () => view.refresh({}));

    // Assert
    expect(creator().survey.title).toBe("Draft");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Publish",
        }),
      );
    });
    await waitFor(() => expect(start).toHaveBeenCalledOnce());
    expect(start.mock.lastCall![1].version).toBe("3");
    expect(save).not.toHaveBeenCalled();
    await screen.findByText("v5 is live", {}, { timeout: 5000 });
    expect(creator().survey.title).toBe("Draft");
    await press("Done");
    expect(creator().survey.title).toBe("Answer");
    await autosave();
    expect(savedSurveys()).toEqual([survey("Answer")]);
    expect(start).toHaveBeenCalledOnce();
  });
});

describe("a form that two people edit", () => {
  const ada = {
    lastModifiedBy: { kind: "user", userId: "7" },
    lastModifiedByName: "Ada Lovelace",
  };

  it("opens for editing on the newest draft, and saves on top of that", async () => {
    // Arrange
    const hers = draftOf("8", "Hers", {
      ...ada,
      lastModifiedAt: new Date().toISOString(),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(lastEditor(hers, Date.now()))),
    );
    render(
      <BuiltInBrand>
        <TooltipProvider>
          <SharedDesigner
            formId="42"
            scope={scope}
            formName="Survey"
            draft={hers}
            editor={lastEditor(hers, Date.now())}
            myUserId="1"
            canEdit
            canPublish
            mayKeepCopies={false}
          />
        </TooltipProvider>
      </BuiltInBrand>,
    );
    await waitFor(() => expect(creator().survey.title).toBe("Hers"));
    const wasReadOnly = creator().readOnly;
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("9", "Her newest", ada)),
    );

    // Act
    await press("Take over");
    await waitFor(() => expect(creator().survey.title).toBe("Her newest"));
    await retitle("Mine");
    await autosave();

    // Assert
    expect(wasReadOnly).toBe(true);
    expect(creator().readOnly).toBe(false);
    expect(save.mock.lastCall![1].version).toBe("9");
    expect(savedSurveys().at(-1)).toEqual(survey("Mine"));
  });

  it("names who saved the other draft, after a save and after a publish", async () => {
    // Arrange
    const hers = draftOf("9", "Theirs", ada);
    save.mockResolvedValueOnce({ kind: "stale", head: hers });
    start.mockResolvedValue({ kind: "stale", head: hers });
    const text = /^Ada Lovelace saved this form's draft/;

    // Act
    const { unmount } = await open({ myUserId: "1" });
    await retitle("Mine");
    await sendNow();
    await conflictDialog();
    const afterSave = screen.queryByText(text);
    unmount();
    scope = `designer-${++scopes}`;
    await open({ myUserId: "1" });
    await publish();
    await conflictDialog();

    // Assert
    expect(afterSave).not.toBeNull();
    expect(screen.getByText(text)).toBeDefined();
  });

  it("tells while the author publishes", async () => {
    // Arrange
    const publishingRef = { current: null as boolean | null };
    await open({ publishingRef });
    const before = publishingRef.current;

    // Act
    await publish();

    // Assert
    expect(before).toBe(false);
    expect(publishingRef.current).toBe(true);
  });
});

describe("changes that cannot be saved step by step", () => {
  it("shows no problem before the author has chosen", async () => {
    // Arrange
    await open();
    vi.mocked(verifiedCheckpoints).mockImplementationOnce(() => {
      throw new Error("does not replay");
    });
    await retitle("Mine");

    // Act
    await sendNow();

    // Assert
    const dialog = await screen.findByRole("alertdialog", {
      name: "Your last changes could not be saved step by step",
    });
    expect(within(dialog).queryByRole("alert")).toBeNull();
  });

  it.each([
    ["valid", JSON.stringify(survey("Typed"))],
    ["invalid", '{ "title": '],
  ])(
    "keep %s text of the JSON tab with the author's version",
    async (_, text) => {
      // Arrange
      await open();
      vi.mocked(verifiedCheckpoints).mockImplementationOnce(() => {
        throw new Error("does not replay");
      });
      await retitle("Mine");
      await typeJson(text);
      await sendNow();
      await screen.findByRole("alertdialog", {
        name: "Your last changes could not be saved step by step",
      });

      // Act
      await press("Save my version");

      // Assert
      await waitFor(() => expect(savedSurveys()[0]).toEqual(survey("Mine")));
      expect(jsonText()).toBe(text);
      if (text.endsWith("}"))
        await waitFor(() =>
          expect(savedSurveys().at(-1)).toEqual(survey("Typed")),
        );
      else await screen.findByText("JSON has errors. Not saved");
    },
  );
});

describe("Publish", () => {
  it.each(["0", "3"])(
    "is off with nothing unpublished on version %s of a form that was published",
    async (version) => {
      // Arrange
      const draft = draftOf(version, "Draft", { hasUnpublishedChanges: false });

      // Act
      await open({ draft });

      // Assert
      expect(button("Publish").hasAttribute("disabled")).toBe(true);
    },
  );

  it("saves unsaved edits, then publishes exactly the version that save returned", async () => {
    // Arrange
    await open();
    await retitle("Edited");
    publishEndsWith(live({ draftVersion: "4" }));
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("4", "Edited", { hasUnpublishedChanges: false })),
    );

    // Act
    await publish();

    // Assert
    await screen.findByText("v5 is live");
    expect(savedSurveys()).toEqual([survey("Edited")]);
    expect(start).toHaveBeenCalledExactlyOnceWith(
      owner(),
      expect.objectContaining({ version: "4" }),
      [],
      undefined,
    );
    await press("Done");
    expect(screen.queryByText("Unpublished changes")).toBeNull();
    expect(button("Publish").hasAttribute("disabled")).toBe(true);
  });

  it("publishes text the JSON tab has not applied yet", async () => {
    // Arrange
    await open();
    await typeJson(JSON.stringify(survey("Typed")));

    // Act
    await publish();

    // Assert
    await waitFor(() => expect(start).toHaveBeenCalledOnce());
    expect(savedSurveys()).toEqual([survey("Typed")]);
    expect(start.mock.lastCall![1].version).toBe("4");
  });

  it("does not publish a draft that was saved elsewhere while it asked", async () => {
    // Arrange
    await open();
    await press("Publish");
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("9", "Theirs")),
    );
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Act
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Publish",
        }),
      );
    });

    // Assert
    expect(start.mock.lastCall![1]).toMatchObject({ version: "3" });
    expect(creator().survey.title).toBe("Draft");
  });

  it("starts one publication for two quick clicks", async () => {
    // Arrange
    await open();
    await press("Publish");
    const confirm = within(screen.getByRole("dialog")).getByRole("button", {
      name: "Publish",
    });

    // Act
    await act(async () => {
      confirm.click();
      confirm.click();
    });

    // Assert
    await screen.findByText("v5 is live");
    expect(start).toHaveBeenCalledOnce();
  });

  it("does not start when the save meets a draft saved elsewhere", async () => {
    // Arrange
    await open();
    await retitle("Mine");
    save.mockResolvedValueOnce({
      kind: "stale",
      head: draftOf("9", "Theirs"),
    });

    // Act
    await publish();

    // Assert
    await conflictDialog();
    expect(start).not.toHaveBeenCalled();
  });

  it.each([
    ["the confirmation", "Cancel", undefined],
    [
      "the findings",
      "Back to editing",
      { ...refused(finding("a")), draftVersion: "4" },
    ],
  ])("publishes nothing more after leaving %s", async (_, leave, ended) => {
    // Arrange
    await open();
    await retitle("Edited");
    if (ended) {
      publishEndsWith(ended);
      await publish();
      await screen.findByText("Review before publishing");
    } else await press("Publish");
    const starts = start.mock.calls.length;
    const saves = save.mock.calls.length;

    // Act
    await press(leave);

    // Assert
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(start).toHaveBeenCalledTimes(starts);
    expect(save).toHaveBeenCalledTimes(saves);
    expect(creator().survey.title).toBe("Edited");
  });

  it("goes on after the dialog is closed, and says when it is live without opening it again", async () => {
    // Arrange
    await open();
    await publish();

    // Act
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("dialog")).getAllByText("Close")[0],
      );
    });

    // Assert
    expect(screen.queryByRole("dialog")).toBeNull();
    screen.getByRole("button", { name: /Publishing/ });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("v5 is live"),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(start).toHaveBeenCalledOnce();
  });

  it.each<[string, Result<FormDraft>]>([
    ["fails", Result.error("Offline.")],
    [
      "returns another editor's later draft",
      Result.success(draftOf("9", "Theirs")),
    ],
  ])(
    "does not call a save made after publishing live when the read that follows %s",
    async (_, read) => {
      // Arrange: version 3 is live, and what that left of the draft is still being read.
      await open();
      let end!: () => void;
      vi.mocked(readDraftAction).mockReturnValueOnce(
        new Promise((resolve) => {
          end = () => resolve(read);
        }),
      );
      await publish();
      await waitFor(() => expect(readDraftAction).toHaveBeenCalled());
      fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
      await retitle("Newer");
      await autosave();

      // Act
      await act(async () => end());

      // Assert
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith("v5 is live"),
      );
      expect(button("Publish").hasAttribute("disabled")).toBe(false);
      screen.getByText("Unpublished changes");
    },
  );

  it("does not call the author's own save someone else's draft", async () => {
    // Arrange: an edit made just before Publish anyway saves as version 4 while version 3 starts.
    await open();
    publishEndsWith(refused(finding("a")));
    await publish();
    await screen.findByText("Review before publishing");
    fireEvent.click(screen.getByRole("checkbox"));
    let answer!: () => void;
    start.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () => resolve({ kind: "stale", head: draftOf("4", "Later") });
      }),
    );
    await act(async () => {
      creator().survey.title = "Later";
      await Promise.resolve();
      fireEvent.click(button("Publish anyway"));
    });
    await autosave();

    // Act
    await act(async () => answer());

    // Assert
    await screen.findByText(/^You saved newer changes/);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it.each<[string, Props]>([
    ["an editor", {}],
    ["someone who may only publish", { canEdit: false }],
  ])(
    "tells %s that an earlier publish may finish when the draft moved after a lost start",
    async (_, props) => {
      // Arrange
      await open(props);
      start
        .mockResolvedValueOnce({ kind: "retry", mayHaveStarted: true })
        .mockResolvedValueOnce({ kind: "stale", head: draftOf("9", "Theirs") });

      // Act
      await publish();

      // Assert
      const dialog = await screen.findByRole(
        "alertdialog",
        {},
        { timeout: 5000 },
      );
      within(dialog).getByText(/Your earlier publish may still finish\./);
      expect(within(dialog).queryByText(/Nothing was published/)).toBeNull();
    },
  );

  it("does not say the form was not published when contact is lost", async () => {
    // Arrange
    await open();
    vi.mocked(readPublicationAction).mockResolvedValue({
      kind: "failed",
      message: "You are signed out.",
    });

    // Act
    await publish();

    // Assert
    await screen.findByText("Publishing is not confirmed");
    screen.getByText(/may still finish/);
  });

  it("asks which draft to keep when the start finds a newer one", async () => {
    // Arrange
    await open();
    start.mockResolvedValue({ kind: "stale", head: draftOf("9", "Theirs") });

    // Act
    await publish();
    await screen.findByRole("alertdialog");
    await press("Save my version");

    // Assert
    await isSaved();
    expect(save).toHaveBeenCalledExactlyOnceWith(owner(), {
      version: "9",
      jsonData: opened.jsonData,
    });
  });

  it("asks which draft to keep when the live form changed under a draft that was never saved", async () => {
    // Arrange: both are version 0; only the token says that they differ.
    const unsaved = (token: string, title: string) =>
      draftOf("0", title, { baselineToken: token.repeat(64) });
    await open({ draft: unsaved("a", "Draft") });
    start.mockResolvedValueOnce({ kind: "stale", head: unsaved("b", "Live") });

    // Act
    await publish();
    await screen.findByRole("alertdialog");
    await press("Load the saved draft");
    await publish();

    // Assert
    expect(creator().survey.title).toBe("Live");
    await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
    expect(start.mock.lastCall![1]).toEqual({
      version: "0",
      baselineToken: "b".repeat(64),
    });
  });

  it("shows the question a finding is about on the canvas", async () => {
    // Arrange
    await open();
    publishEndsWith(refused(finding("a")));
    await publish();
    await screen.findByText("Review before publishing");
    act(() => {
      creator().selectedElement = creator().survey;
    });

    // Act
    await press(/^Go to question/);

    // Assert
    await waitFor(() =>
      expect(creator().selectedElement).toBe(
        creator().survey.getQuestionByName("q"),
      ),
    );
    expect(creator().activeTab).toBe(SURVEY_CREATOR_BUILT_IN_TAB.designer);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends the same draft again with each warning the author accepted", async () => {
    // Arrange
    await open();
    publishEndsWith(refused(finding("a"), finding("b")));
    await publish();
    await screen.findByText("Review before publishing");
    const isBlocked = () => button("Publish anyway").hasAttribute("disabled");
    const [first, second] = screen.getAllByRole("checkbox");

    // Act
    fireEvent.click(first);
    expect(isBlocked()).toBe(true);
    fireEvent.click(second);
    expect(isBlocked()).toBe(false);
    publishEndsWith(live());
    await press("Publish anyway");

    // Assert
    await screen.findByText("v5 is live");
    expect(start.mock.lastCall!.slice(1)).toEqual([
      expect.objectContaining({ version: "3" }),
      [
        { key: "a", reviewToken: "token-a" },
        { key: "b", reviewToken: "token-b" },
      ],
      undefined,
    ]);
  });

  it.each([
    ["warnings", "Review before publishing", finding("a")],
    [
      "a blocking finding",
      "This draft can't be published yet",
      finding("a", { blocking: true, requiresAck: false, reviewToken: null }),
    ],
  ])(
    "saves and checks again when the author edited during a check that found %s",
    async (_, title, found) => {
      // Arrange
      await open();
      let end!: () => void;
      vi.mocked(readPublicationAction).mockReturnValueOnce(
        new Promise((resolve) => {
          end = () => resolve({ kind: "run", run: refused(found) });
        }),
      );
      await publish();
      await waitFor(() => expect(readPublicationAction).toHaveBeenCalled(), {
        timeout: 6000,
      });
      fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
      await retitle("Newer");

      // Act
      await act(async () => end());

      // Assert
      await screen.findByText(title);
      screen.getByText(/Your unsaved changes are not part of this check\./);
      expect(screen.queryByRole("checkbox")).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Publish anyway" }),
      ).toBeNull();
      publishEndsWith({ ...refused(finding("a")), draftVersion: "4" });
      await press("Check again");
      await press("Publish");
      await screen.findByRole("checkbox", {}, { timeout: 5000 });
      expect(savedSurveys()).toEqual([survey("Newer")]);
      expect(start).toHaveBeenCalledTimes(2);
      expect(start.mock.lastCall!.slice(1)).toEqual([
        { version: "4" },
        [],
        undefined,
      ]);
      expect(button("Publish anyway").hasAttribute("disabled")).toBe(true);
      expect(screen.queryByText(/not part of this check/)).toBeNull();
    },
  );

  it("checks again when the author saved newer changes after the check", async () => {
    // Arrange
    await open();
    publishEndsWith(refused(finding("a")));
    await publish();
    await screen.findByText("Review before publishing");

    // Act
    await retitle("Newer");
    await autosave();

    // Assert
    await screen.findByText(/^The draft has changed since this check\./);
    expect(screen.queryByText(/Your unsaved changes/)).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Publish anyway" })).toBeNull();
    publishEndsWith({ ...refused(finding("a")), draftVersion: "4" });
    await press("Check again");
    await press("Publish");
    await screen.findByRole("checkbox", {}, { timeout: 5000 });
    expect(save).toHaveBeenCalledOnce();
    expect(start.mock.lastCall!.slice(1)).toEqual([
      { version: "4" },
      [],
      undefined,
    ]);
  });

  it.each([
    ["fails", publication({ status: "failed" })],
    ["is not confirmed", undefined],
  ])(
    "asks before it publishes newer edits after a publish that %s",
    async (_, run) => {
      // Arrange
      await open();
      if (run) publishEndsWith(run);
      else
        vi.mocked(readPublicationAction).mockResolvedValue({
          kind: "failed",
          message: "Signed out.",
        });
      await publish();
      await screen.findByRole("button", { name: "Try again" });
      await retitle("Newer");

      // Act
      await press("Try again");

      // Assert
      screen.getByText("Publish this form?");
      expect(start).toHaveBeenCalledOnce();
    },
  );

  it.each([[false], [true]])(
    "tries again: with newer changes saved (%s) it asks first",
    async (isNewer) => {
      // Arrange
      await open();
      publishEndsWith(publication({ status: "failed" }));
      await publish();
      await screen.findByRole("button", { name: "Try again" });
      if (isNewer) {
        await retitle("Newer");
        await autosave();
      }

      // Act
      await press("Try again");

      // Assert
      expect(start).toHaveBeenCalledTimes(isNewer ? 1 : 2);
      expect(screen.queryByText("Publish this form?") !== null).toBe(isNewer);
    },
  );

  it("opens again when the form is live but work after publishing did not finish", async () => {
    // Arrange
    await open();
    publishEndsWith(live({ status: "failed" }));
    await publish();

    // Act
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);

    // Assert
    await screen.findByText(/some work after publishing did not finish/);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("does not claim the publication of another live form under the same version zero", async () => {
    // Arrange
    const [mine, theirs] = ["a".repeat(64), "b".repeat(64)];
    await open({ draft: draftOf("0", "Draft", { baselineToken: mine }) });
    publishEndsWith(live({ draftVersion: "0", baselineToken: theirs }));

    // Act
    await publish();

    // Assert
    await screen.findByText("Your draft is not published yet");
  });

  it("reports a draft that was never saved as live", async () => {
    // Arrange
    const baselineToken = "a".repeat(64);
    await open({ draft: draftOf("0", "Draft", { baselineToken }) });
    publishEndsWith(live({ draftVersion: "0", baselineToken }));

    // Act
    await publish();

    // Assert
    await screen.findByText("v5 is live");
  });

  it("offers no way past a blocking finding", async () => {
    // Arrange
    await open();
    publishEndsWith(
      refused(
        finding("a", { blocking: true, requiresAck: false, reviewToken: null }),
        finding("b"),
      ),
    );

    // Act
    await publish();

    // Assert
    await screen.findByText("This draft can't be published yet");
    screen.getByText("Finding a");
    screen.getByText("Finding b");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Publish anyway" })).toBeNull();
  });

  it("does not claim another draft's publication as this one", async () => {
    // Arrange
    await open();
    start.mockResolvedValue({ kind: "running", id: "76" });
    publishEndsWith(
      live({ id: "76", draftVersion: "2", definitionNumber: "4" }),
    );

    // Act
    await publish();

    // Assert
    await screen.findByText("Your draft is not published yet");
    screen.getByText(/^v4 went live from another save/);
  });

  it.each([
    [
      "content that was already live",
      { outcome: "unchanged", committedAt: null },
      "v5 is live",
    ],
    ["work after publishing that failed", { status: "failed" }, "v5 is live"],
  ])("reports %s", async (_, fields, title) => {
    // Arrange
    await open();
    publishEndsWith(live(fields as Partial<FormPublication>));

    // Act
    await publish();

    // Assert
    await screen.findByText(title);
  });

  it("reports a publication that failed, and can try again", async () => {
    // Arrange
    await open();
    publishEndsWith(
      publication({ status: "failed", failureReason: "It stopped." }),
    );

    // Act
    await publish();

    // Assert
    await screen.findByText("It stopped.");
    screen.getByRole("button", { name: "Try again" });
  });

  it("is disabled and says why without the permission, while edits still save", async () => {
    // Arrange
    await open({ canPublish: false });

    // Act
    await retitle("Edited");
    fireEvent.focus(button("Publish").parentElement!);

    // Assert
    expect(button("Publish").hasAttribute("disabled")).toBe(true);
    await screen.findAllByText(
      "You don't have permission to publish this form.",
    );
    await autosave();
    expect(save).toHaveBeenCalledOnce();
  });

  it("keeps the canvas on its version when someone saved while it was publishing", async () => {
    // Arrange
    await open();
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("9", "Theirs")),
    );

    // Act
    await publish();
    await screen.findByText("v5 is live");
    await press("Done");
    await retitle("Edited");
    await autosave();

    // Assert
    expect(save.mock.lastCall![1].version).toBe("3");
  });
});

describe("the first publish of a form", () => {
  const baselineToken = "a".repeat(64);
  /** A new form as its author finds it: live since it was made, never edited, never published. */
  const fresh = draftOf("0", "Draft", {
    baselineToken,
    activeNumber: 1,
    hasUnpublishedChanges: false,
  });
  const openNew = (props: Props = {}) =>
    open({ draft: fresh, awaitsFirstPublish: true, ...props });
  const firstLive = () =>
    publishEndsWith(
      live({ draftVersion: "0", baselineToken, definitionNumber: "2" }),
    );
  const canPublish = () => !button("Publish").hasAttribute("disabled");

  /** The same survey, live as v2: at version 0 only the token says that something happened. */
  const published = {
    ...fresh,
    baselineToken: "b".repeat(64),
    activeNumber: 2,
  };
  const ALREADY = /already get this draft/;
  const answersPrivate = () =>
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(
        url.endsWith("/who-can-open")
          ? {
              access: {
                isEnabled: true,
                isPublic: false,
                limitOnePerUser: false,
              },
              settingsHref: "/forms/42/settings",
            }
          : null,
      ),
    );

  beforeEach(() => {
    firstLive();
    vi.mocked(readDraftAction).mockImplementation(async () =>
      Result.success(start.mock.calls.length > 0 ? published : fresh),
    );
  });

  it("goes ahead without an edit, and says so without a list of changes", async () => {
    // Arrange
    await openNew();

    // Act
    await press("Publish");

    // Assert
    const dialog = within(screen.getByRole("dialog"));
    dialog.getByText(/^This form is published for the first time\./);
    expect(dialog.queryByText(/what changed|no changes/i)).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Publish" }));
    await screen.findByRole("dialog", { name: "Your form is live" });
    expect(start).toHaveBeenCalledOnce();
    expect(start.mock.lastCall![1]).toEqual({ version: "0", baselineToken });
  });

  it.each([
    ["the draft is read again", () => {}],
    [
      "the draft cannot be read again",
      () => vi.mocked(readDraftAction).mockRejectedValue(new Error("offline")),
    ],
  ])("turns Publish off until something changes, when %s", async (_, given) => {
    // Arrange
    given();
    await openNew();
    await publish();
    await screen.findByText("Your form is live");

    // Act
    await press("Done");

    // Assert
    expect(canPublish()).toBe(false);
    await retitle("Edited");
    await autosave();
    publishEndsWith(live({ draftVersion: "1", definitionNumber: "3" }));
    await press("Publish");
    expect(screen.queryByText(/for the first time/)).toBeNull();
    await press("Close");
    await publish();
    await screen.findByText("v3 is live");
  });

  it("shows in the header who can open the form once the author chose", async () => {
    // Arrange
    let isPublic = false;
    const whoCanOpen = () => ({
      access: { isEnabled: true, isPublic, limitOnePerUser: false },
      settingsHref: "/forms/42/settings",
    });
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(url.endsWith("/who-can-open") ? whoCanOpen() : null),
    );
    vi.mocked(saveFormAccessAction).mockImplementation(async (_, choice) => {
      isPublic = choice.isPublic;
      return { kind: "saved" };
    });
    await openNew({ isPublic: false });
    await publish();
    fireEvent.click(
      await screen.findByRole("radio", { name: "Anyone with the link" }),
    );

    // Act
    await press("Continue");

    // Assert
    await screen.findByText("Share link");
    await press("Done");
    expect(screen.getByText("Public")).toBeTruthy();
    expect(screen.queryByText("Private")).toBeNull();
  });

  it("offers to discard only once there is a published version to go back to", async () => {
    // Arrange
    const discardItem = () => screen.getByRole("menuitem", { name: /Discard/ });
    // As the API does, a save names the live version, which a new form has from the start.
    let activeNumber = 1;
    save.mockImplementation(async (_, { version, jsonData }) => ({
      kind: "saved",
      head: draftOf(`${Number(version) + 1}`, JSON.parse(jsonData).title, {
        jsonData,
        activeNumber,
      }),
    }));
    await openNew();
    await retitle("Edited");
    await autosave();

    // Act
    await openDraftMenu();

    // Assert
    within(discardItem()).getByText("This form has not been published yet.");
    expect(discardItem().getAttribute("aria-disabled")).toBe("true");
    await act(async () => {
      fireEvent.keyDown(discardItem(), { key: "Escape" });
    });
    activeNumber = 2;
    vi.mocked(readDraftAction).mockImplementation(async () =>
      Result.success(
        draftOf("1", "Edited", {
          activeNumber: start.mock.calls.length ? 2 : 1,
          hasUnpublishedChanges: !start.mock.calls.length,
        }),
      ),
    );
    publishEndsWith(live({ draftVersion: "1", definitionNumber: "2" }));
    await publish();
    await screen.findByText("Your form is live");
    await press("Done");
    await retitle("Edited again");
    await autosave();
    await openDraftMenu();
    expect(discardItem().getAttribute("aria-disabled")).not.toBe("true");
  });

  it("is said in the message when the dialog was closed meanwhile", async () => {
    // Arrange
    await openNew();
    await publish();

    // Act
    await closePublish();

    // Assert
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Your form is live"),
    );
  });

  it.each([
    ["someone who may edit", true],
    ["someone who may only publish", false],
  ])(
    "is over when the browser's Back shows %s the page from before it",
    async (_, canEdit) => {
      // Arrange
      const { unmount } = await openNew({ canEdit });
      await publish();
      await screen.findByText("Your form is live");
      await press("Done");
      unmount();

      // Act
      await openNew({ canEdit });

      // Assert
      expect(canPublish()).toBe(false);
    },
  );

  it("shows another account its own page, not what this one read since", async () => {
    // Arrange
    const { unmount } = await openNew({ canEdit: false });
    await publish();
    await screen.findByText("Your form is live");
    await press("Done");
    unmount();

    // Act
    await openNew({ canEdit: false, scope: `${scope}-other` });

    // Assert
    expect(canPublish()).toBe(true);
  });

  it("stays with the account that opened the form when a page refresh comes from another one", async () => {
    // Arrange
    const other = `${scope}-other`;
    const { refresh, unmount } = await openNew({ canEdit: false });
    refresh({
      draft: fresh,
      awaitsFirstPublish: true,
      canEdit: false,
      scope: other,
    });

    // Act
    await publish();

    // Assert
    await screen.findByText("Your form is live");
    expect(start.mock.lastCall![0]).toEqual(owner());
    for (const [reader] of vi.mocked(readDraftAction).mock.calls)
      expect(reader).toEqual(owner());
    unmount();
    const again = await openNew({ canEdit: false, scope: other });
    expect(canPublish()).toBe(true);
    again.unmount();
    await openNew({ canEdit: false });
    expect(canPublish()).toBe(false);
  });

  it("is still a first one after an edit", async () => {
    // Arrange
    save.mockImplementation(async (_, { jsonData }) => ({
      kind: "saved",
      head: { ...fresh, version: "1", jsonData, hasUnpublishedChanges: true },
    }));
    await openNew();
    await retitle("Edited");
    await autosave();

    // Act
    await press("Publish");

    // Assert
    screen.getByText(/^This form is published for the first time\./);
  });

  it("is not claimed when the form had this version already", async () => {
    // Arrange
    await openNew();
    publishEndsWith(
      live({
        draftVersion: "0",
        baselineToken,
        definitionNumber: "2",
        outcome: "unchanged",
      }),
    );

    // Act
    await publish();

    // Assert
    await screen.findByText("v2 is live");
  });

  it("is over when another save of the draft went live instead", async () => {
    // Arrange: the new number cannot be read.
    vi.mocked(readDraftAction).mockRejectedValue(new Error("offline"));
    await openNew();
    publishEndsWith(live({ draftVersion: "4" }));
    await publish();
    await screen.findByText("Your draft is not published yet");

    // Act
    await press("Close");

    // Assert
    expect(canPublish()).toBe(false);
  });

  it("is still to come after a publish that failed", async () => {
    // Arrange
    await openNew();
    vi.mocked(readDraftAction).mockResolvedValue(Result.success(fresh));
    publishEndsWith(
      publication({ status: "failed", draftVersion: "0", baselineToken }),
    );
    await publish();
    await screen.findByText("The form was not published");

    // Act
    firstLive();
    await press("Try again");

    // Assert
    await screen.findByText("Your form is live");
  });

  it.each([
    ["someone who may edit", true],
    ["someone who may only publish", false],
  ])(
    "is not offered to %s once a colleague published the form",
    async (_, canEdit) => {
      // Arrange
      answersPrivate();
      await openNew({ canEdit });
      vi.mocked(readDraftAction).mockResolvedValue(Result.success(published));

      // Act
      await press("Publish");

      // Assert
      await screen.findByRole("dialog", { name: "v2 is live" });
      screen.getByText(ALREADY);
      await screen.findByText(/^Only people in your organization can open/);
      expect(screen.queryByRole("radio")).toBeNull();
      await press("Done");
      expect(canPublish()).toBe(false);
      expect(start).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["someone who may edit", true],
    ["someone who may only publish", false],
  ])(
    "is no conflict for %s when a colleague was faster",
    async (_, canEdit) => {
      // Arrange
      answersPrivate();
      await openNew({ canEdit });
      start.mockResolvedValue({ kind: "stale", head: published });

      // Act
      await publish();

      // Assert
      await screen.findByRole("dialog", { name: "v2 is live" });
      screen.getByText(ALREADY);
      await screen.findByText(/^Only people in your organization can open/);
      expect(screen.queryByRole("radio")).toBeNull();
      expect(screen.queryByRole("alertdialog")).toBeNull();
      await press("Done");
      expect(canPublish()).toBe(false);
    },
  );

  /** The author edits and opens Publish again while its first look for a colleague's publish still runs. */
  async function editDuringTheFirstRead() {
    const read = Promise.withResolvers<Result<FormDraft>>();
    vi.mocked(readDraftAction).mockReturnValue(read.promise);
    const saving = Promise.withResolvers<Awaited<ReturnType<typeof save>>>();
    save.mockReturnValue(saving.promise);
    await openNew();
    await press("Publish");
    await closePublish();
    await retitle("Edited");
    await press("Publish");
    await act(async () => read.resolve(Result.success(published)));
    await screen.findByText("v2 is live");
    return saving;
  }

  it("names an edit made since that a colleague's publish does not have", async () => {
    // Arrange & Act
    await editDuringTheFirstRead();

    // Assert
    expect(
      screen.getByText(/Your unsaved changes are not in it\.$/),
    ).not.toBeNull();
    expect(screen.queryByText(/nothing new to publish/)).toBeNull();
  });

  it("names an edit saved while a colleague's faster publish was found", async () => {
    // Arrange
    const started = Promise.withResolvers<Awaited<ReturnType<typeof start>>>();
    start.mockReturnValue(started.promise);
    const read = Promise.withResolvers<Result<FormDraft>>();
    save.mockImplementation(async (_, { jsonData }) => ({
      kind: "saved",
      head: draftOf("1", "Edited", { jsonData, activeNumber: 2 }),
    }));
    await openNew();
    await publish();
    await retitle("Edited");
    vi.mocked(readDraftAction).mockReturnValue(read.promise);

    // Act
    await act(async () => started.resolve({ kind: "stale", head: published }));
    await waitFor(() => expect(save).toHaveBeenCalled(), { timeout: 5000 });
    await act(async () => read.resolve(Result.success(published)));

    // Assert
    await screen.findByText("v2 is live");
    expect(
      screen.getByText(/newer changes that are not published\.$/),
    ).not.toBeNull();
    expect(screen.queryByText(/nothing new to publish/)).toBeNull();
  });

  it("names no change when a colleague published this very draft and it cannot be read again", async () => {
    // Arrange
    const saved = draftOf("1", "Edited", { baselineToken, activeNumber: 1 });
    await openNew({ draft: saved });
    vi.mocked(readDraftAction).mockRejectedValue(new Error("offline"));
    start.mockResolvedValue({
      kind: "stale",
      head: {
        ...saved,
        baselineToken: published.baselineToken,
        activeNumber: 2,
        hasUnpublishedChanges: false,
      },
    });

    // Act
    await publish();

    // Assert
    await screen.findByText("v2 is live");
    expect(screen.getByText(ALREADY)).not.toBeNull();
    await press("Done");
    expect(canPublish()).toBe(false);
  });

  it("still says that a colleague published the form when a conflict follows", async () => {
    // Arrange
    const saving = await editDuringTheFirstRead();

    // Act
    await act(async () =>
      saving.resolve({ kind: "stale", head: draftOf("9", "Theirs") }),
    );

    // Assert
    await screen.findByRole("alertdialog");
    expect(screen.getByText("v2 is live")).not.toBeNull();
  });

  it("is said in the message when a colleague was faster and the dialog was closed", async () => {
    // Arrange
    let answer = () => {};
    start.mockReturnValue(
      new Promise((resolve) => {
        answer = () => resolve({ kind: "stale", head: published });
      }),
    );
    await openNew();
    await publish();
    await closePublish();

    // Act
    await act(async () => answer());

    // Assert
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("v2 is live"),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("knows the draft that went live while a colleague's publish is still ending", async () => {
    // Arrange: the draft, with its new token, is read before the running publication.
    const running = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", (url: string) =>
      url.includes("running-publication")
        ? running.promise
        : new Promise(() => {}),
    );
    await openNew();
    vi.mocked(readDraftAction).mockResolvedValue(Result.success(published));
    const theirs = live({
      draftVersion: "0",
      baselineToken,
      definitionNumber: "2",
    });
    publishEndsWith(theirs);
    await press("Publish");
    await screen.findByText("v2 is live");

    // Act
    await act(async () =>
      running.resolve(Response.json({ ...theirs, completedAt: null })),
    );

    // Assert
    await screen.findByText("Publishing the draft");
    await screen.findByText(/ is live$/);
    expect(screen.queryByText("Your draft is not published yet")).toBeNull();
  });

  it("is over when a colleague published the form while Publish asked about an edit", async () => {
    // Arrange
    await openNew();
    await retitle("Edited");
    await press("Publish");
    save.mockImplementation(async (_, { jsonData }) => ({
      kind: "saved",
      head: draftOf("1", "Edited", { jsonData, activeNumber: 2 }),
    }));
    publishEndsWith(live({ draftVersion: "1", definitionNumber: "3" }));

    // Act
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Publish",
        }),
      );
    });

    // Assert
    expect(await screen.findByText("v3 is live")).toBeTruthy();
  });

  it("asks about edits made since a colleague published the form", async () => {
    // Arrange
    save.mockReturnValue(new Promise(() => {}));
    await openNew();
    await retitle("Edited");
    vi.mocked(readDraftAction).mockResolvedValue(Result.success(published));

    // Act
    await press("Publish");

    // Assert
    await waitFor(() =>
      expect(screen.queryByText(/for the first time/)).toBeNull(),
    );
    screen.getByRole("dialog", { name: "Publish this form?" });
  });

  it("is over when a colleague published the form", async () => {
    // Arrange
    await openNew();
    expect(canPublish()).toBe(true);
    vi.mocked(readDraftAction).mockResolvedValue(Result.success(published));

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    await waitFor(() => expect(canPublish()).toBe(false));
  });
});

describe("without the permission to edit", () => {
  it("shows a read-only canvas and no assistant", async () => {
    // Arrange
    assistant();

    // Act
    await open({ canEdit: false });

    // Assert
    expect(creator().readOnly).toBe(true);
    expect(creator().survey.title).toBe("Draft");
    expect(screen.queryByLabelText("Your prompt here")).toBeNull();
    screen.getByText("View only");
  });

  it.each([
    ["the canvas", () => retitle("Stray")],
    ["the JSON tab", () => typeJson('{ "title": ')],
  ])(
    "publishes the saved draft without saving, whatever changed on %s",
    async (_, change) => {
      // Arrange
      await open({ canEdit: false });
      await change();
      await sendNow();
      expect(screen.queryByText(/^(Saved|Saving|Not saved)/)).toBeNull();
      expect(leavingAsks()).toBe(false);

      // Act
      await press("Publish");
      expect(screen.queryByText(/saved first/)).toBeNull();
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Publish",
        }),
      );

      // Assert
      await screen.findByText("v5 is live");
      expect(start.mock.lastCall![1].version).toBe("3");
      expect(save).not.toHaveBeenCalled();
    },
  );

  it("loads a draft saved elsewhere, then publishes that one", async () => {
    // Arrange
    await open({ canEdit: false });
    start.mockResolvedValueOnce({
      kind: "stale",
      head: draftOf("9", "Theirs"),
    });

    // Act
    await publish();
    await screen.findByRole("alertdialog");
    expect(
      screen.queryByRole("button", { name: "Save my version" }),
    ).toBeNull();
    await press("Load the saved draft");
    await publish();

    // Assert
    expect(creator().survey.title).toBe("Theirs");
    await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
    expect(start.mock.lastCall![1].version).toBe("9");
    expect(save).not.toHaveBeenCalled();
  });
});

describe("the theme", () => {
  const pickTheme = () =>
    act(async () => {
      creator().theme = { id: "9", themeName: "Blue" } as never;
    });

  it("is saved to the live form only by Save theme, without writing the draft", async () => {
    // Arrange
    theme("9");
    await open();
    await pickTheme();
    await autosave();
    expect(updateFormThemeAction).not.toHaveBeenCalled();
    expect(leavingAsks()).toBe(true);

    // Act
    await press("Save theme");

    // Assert
    expect(updateFormThemeAction).toHaveBeenCalledExactlyOnceWith({
      formId: "42",
      themeId: "9",
    });
    expect(save).not.toHaveBeenCalled();
  });

  it("is not reported as saved when saving it fails", async () => {
    // Arrange
    theme("9");
    await open();
    await pickTheme();
    vi.mocked(updateFormThemeAction).mockResolvedValue(Result.error("No."));

    // Act
    await press("Save theme");

    // Assert
    expect(toast.error).toHaveBeenCalledWith("No.");
    expect(toast.success).not.toHaveBeenCalled();
    expect(leavingAsks()).toBe(true);
  });

  it("does not go live when its own changes could not be saved", async () => {
    // Arrange
    theme("9", "failed");
    await open();
    await pickTheme();

    // Act
    await press("Save theme");

    // Assert
    expect(updateFormThemeAction).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(leavingAsks()).toBe(true);
  });

  it.each<[string, ThemeSaveOutcome, string[][]]>([
    // Another editor may have given the form another theme meanwhile.
    [
      "does not claim that its own changes are live",
      "saved",
      [["Theme saved."]],
    ],
    ["claims nothing when the author discards its changes", "unchanged", []],
  ])("%s", async (_, outcome, messages) => {
    // Arrange
    theme(undefined, outcome);
    vi.mocked(useThemeManagement).mockReturnValue({
      ...vi.mocked(useThemeManagement)({} as never),
      isThemeDirty: true,
    });
    await open();

    // Act
    await press("Save theme");

    // Assert
    expect(updateFormThemeAction).not.toHaveBeenCalled();
    expect(vi.mocked(toast.success).mock.calls).toEqual(messages);
  });

  it("is not saved, and says so, when the request is lost", async () => {
    // Arrange
    theme("9");
    await open();
    await pickTheme();
    vi.mocked(updateFormThemeAction).mockRejectedValue(new Error("offline"));

    // Act
    await press("Save theme");

    // Assert
    expect(toast.error).toHaveBeenCalledOnce();
    button("Save theme");
  });

  it("is left out of Publish, which says so", async () => {
    // Arrange
    theme("9");
    await open();
    await pickTheme();

    // Act
    await press("Publish");
    screen.getByText(/^Your theme change is not saved/);
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Publish",
      }),
    );

    // Assert
    await screen.findByText("v5 is live");
    expect(updateFormThemeAction).not.toHaveBeenCalled();
    expect(leavingAsks()).toBe(true);
  });
});

describe("the assistant", () => {
  it("leaves the focus where it is when the designer opens", async () => {
    // Arrange
    assistant();
    const elsewhere = document.createElement("button");
    document.body.append(elsewhere);
    onTestFinished(() => elsewhere.remove());
    elsewhere.focus();

    // Act
    await open();

    // Assert
    expect(promptBox()).toBeTruthy();
    expect(document.activeElement).toBe(elsewhere);
  });

  /** The open conversation gets this answer. */
  async function answer(
    { refresh }: Awaited<ReturnType<typeof open>>,
    title = "Answer",
  ) {
    assistant(survey(title));
    await act(async () => refresh({}));
  }
  const question = () =>
    screen.queryByRole("alertdialog", {
      name: "Replace your edits with the assistant's version?",
    });

  it("does not put its earlier result on the canvas, and is asked about the canvas", async () => {
    // Arrange
    assistant(survey("Assistant"));

    // Act
    await open();
    await retitle("Edited");
    await ask("Add a page");

    // Assert
    expect(creator().survey.title).toBe("Edited");
    expect(sendPrompt).toHaveBeenCalledExactlyOnceWith(
      "Add a page",
      JSON.stringify(survey("Edited")),
    );
    expect(promptBox().value).toBe("");
  });

  it("is asked about text the JSON tab has not applied yet", async () => {
    // Arrange
    assistant();
    await open();
    await typeJson(JSON.stringify(survey("Typed")));

    // Act
    await ask("Add a page");

    // Assert
    expect(sendPrompt).toHaveBeenCalledExactlyOnceWith(
      "Add a page",
      JSON.stringify(survey("Typed")),
    );
  });

  it("is not asked while the JSON tab's text is invalid, and says why", async () => {
    // Arrange
    assistant();
    await open();
    await typeJson('{ "title": ');

    // Act
    await ask("Add a page");

    // Assert
    expect(sendPrompt).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      "Please fix the errors in the JSON schema and try again.",
    );
    expect(promptBox().value).toBe("Add a page");
    expect(jsonText()).toBe('{ "title": ');
  });

  it.each([
    ["the canvas", false],
    ["the JSON tab", true],
  ])("shows a new answer over %s and saves it", async (_, onJsonTab) => {
    // Arrange
    assistant(survey("Earlier"));
    const view = await open();
    if (onJsonTab) await typeJson(JSON.stringify(survey("Typed")));
    else await retitle("Edited");
    await ask("Add a page");

    // Act
    await answer(view);

    // Assert
    expect(question()).toBeNull();
    expect(creator().JSON).toEqual(survey("Answer"));
    expect(leavingAsks()).toBe(true);
    await autosave();
    expect(savedSurveys().at(-1)).toEqual(survey("Answer"));
  });

  const newerEdits = [
    {
      where: "the canvas",
      edit: () => retitle("Newer"),
      shown: () => creator().JSON as unknown,
      edited: survey("Newer") as unknown,
    },
    {
      where: "the JSON tab",
      edit: () => typeJson(JSON.stringify(survey("Newer"))),
      shown: jsonText,
      edited: JSON.stringify(survey("Newer")),
    },
    {
      where: "the JSON tab, still invalid",
      edit: () => typeJson('{ "title": '),
      shown: jsonText,
      edited: '{ "title": ',
    },
  ];

  it.each(newerEdits)(
    "keeps edits made on $where while it was answering",
    async ({ edit, shown, edited }) => {
      // Arrange
      assistant();
      const view = await open();
      await ask("Add a page");
      await edit();

      // Act
      await answer(view);

      // Assert
      expect(question()).toBeTruthy();
      expect(shown()).toEqual(edited);
      await press("Keep my edits");
      expect(question()).toBeNull();
      expect(shown()).toEqual(edited);
      expect(leavingAsks()).toBe(true);
    },
  );

  it.each(newerEdits)(
    "replaces edits made on $where only after a yes",
    async ({ edit }) => {
      // Arrange
      assistant();
      const view = await open();
      await ask("Add a page");
      await edit();
      await answer(view);

      // Act
      await press("Replace my edits");

      // Assert
      expect(question()).toBeNull();
      expect(creator().JSON).toEqual(survey("Answer"));
      expect(leavingAsks()).toBe(true);
      await autosave();
      expect(savedSurveys().at(-1)).toEqual(survey("Answer"));
    },
  );
});

describe("discarding the unpublished changes", () => {
  const published = draftOf("3", "Draft", {
    activeNumber: 4,
    liveTargetToken: "c".repeat(64),
  });
  const reset = draftOf("4", "Live", { hasUnpublishedChanges: false });
  const reads = (head: FormDraft) =>
    vi.mocked(readDraftAction).mockResolvedValue(Result.success(head));
  async function askToDiscard() {
    await openDraftMenu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: /Discard/ }));
    });
  }
  const comeBack = () =>
    act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

  beforeEach(() => {
    reads(published);
    // No publication runs.
    vi.stubGlobal("fetch", (url: string) =>
      url.includes("running-publication")
        ? Promise.resolve(Response.json(null))
        : new Promise(() => {}),
    );
    vi.mocked(discardDraftAction).mockResolvedValue({
      kind: "saved",
      head: reset,
    });
  });

  it("shows the live form, and saves the next edit on top of it", async () => {
    // Arrange
    await open({ draft: published });
    await askToDiscard();

    // Act
    await press("Discard changes");

    // Assert
    expect(creator().survey.title).toBe("Live");
    expect(screen.queryByText("Unpublished changes")).toBeNull();
    await retitle("Next");
    await autosave();
    expect(save.mock.calls.at(-1)?.[1].version).toBe("4");
  });

  it.each(["before", "after"])(
    "shows the live form when the author left while it ran, and it ended %s they came back",
    async (when) => {
      // Arrange
      const answer = Promise.withResolvers<DiscardResult>();
      vi.mocked(discardDraftAction).mockReturnValue(answer.promise);
      const end = () =>
        act(async () => answer.resolve({ kind: "saved", head: reset }));
      const view = await open({ draft: published });
      await askToDiscard();
      await press("Discard changes");
      view.unmount();
      if (when === "before") await end();

      // Act
      render(designer({ draft: published }));
      if (when === "after") {
        await wait(100);
        await end();
      }

      // Assert
      await screen.findByText("Canvas");
      await waitFor(() => expect(creator().survey.title).toBe("Live"));
      await retitle("Next");
      await autosave();
      expect(save.mock.calls.at(-1)?.[1].version).toBe("4");
    },
  );

  it("opens again although the discard gets no answer, and shows the live form once a late one came", async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
    const answer = Promise.withResolvers<DiscardResult>();
    vi.mocked(discardDraftAction).mockReturnValue(answer.promise);
    const view = await open({ draft: published });
    await askToDiscard();
    await press("Discard changes");
    view.unmount();
    const again = render(designer({ draft: published }));
    await screen.findByText("Finishing your last save…");

    // Act
    await act(() => vi.advanceTimersByTimeAsync(61_000));

    // Assert
    await screen.findByText("Canvas");
    await act(async () => answer.resolve({ kind: "saved", head: reset }));
    again.unmount();
    render(designer({ draft: published }));
    await waitFor(() => expect(creator().survey.title).toBe("Live"));
  });

  it("checks the next draft before publishing, not the discarded one", async () => {
    // Arrange
    const checked = vi.fn();
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (url.includes("running-publication"))
        return Promise.resolve(Response.json(null));
      if (url.includes("check-run")) checked(JSON.parse(String(init?.body)));
      return new Promise(() => {});
    });
    await open({ draft: published });
    await press("Publish");
    await closePublish();
    await askToDiscard();
    await press("Discard changes");

    // Act
    await retitle("Next");
    await autosave();
    await press("Publish");

    // Assert
    const versions = checked.mock.calls.map(([{ version }]) => version);
    expect(versions).toEqual(["3", "5"]);
  });

  it("is off while the JSON tab holds text that is not saved", async () => {
    // Arrange
    await open({ draft: published });
    await typeJson("{ not json");

    // Act
    await askToDiscard();

    // Assert
    expect(
      screen.getByRole("menuitem", { name: /Discard/ }).textContent,
    ).toContain("Your latest changes are not saved yet.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("is off while this designer publishes", async () => {
    // Arrange
    start.mockReturnValue(new Promise(() => {}));
    await open({ draft: published });
    await publish();
    await waitFor(() => expect(start).toHaveBeenCalled());
    await closePublish();

    // Act
    await openDraftMenu();

    // Assert
    expect(
      screen.getByRole("menuitem", { name: /Discard/ }).textContent,
    ).toContain("Wait until publishing has ended.");
  });

  it("is not offered to someone who may only look", async () => {
    // Arrange & Act
    await open({ draft: published, canEdit: false });

    // Assert
    expect(screen.queryByRole("button", { name: "Draft actions" })).toBeNull();
  });

  it("keeps the draft on screen while it asks, also when the author comes back", async () => {
    // Arrange
    await open({ draft: published });
    await askToDiscard();
    reads(draftOf("9", "Theirs", { activeNumber: 4 }));

    // Act
    await comeBack();

    // Assert
    expect(creator().survey.title).toBe("Draft");
  });

  it("holds the assistant's answer until it is closed", async () => {
    // Arrange
    assistant();
    const view = await open({ draft: published });
    await ask("Add a page");
    await askToDiscard();

    // Act
    assistant(survey("Answer"));
    await act(async () => view.refresh({ draft: published }));

    // Assert
    expect(creator().survey.title).toBe("Draft");
    await press("Cancel");
    expect(creator().survey.title).toBe("Answer");
  });
});

describe("Copy link", () => {
  const writeText = vi.fn(() => Promise.resolve());
  /** Who can open the form, as it is when asked. */
  let now: Record<string, unknown> | null;
  const openToAll = {
    isEnabled: true,
    isPublic: true,
    publishedAt: "2026-12-01T00:00:00Z",
    limitOnePerUser: false,
  };
  beforeEach(() => {
    now = openToAll;
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(
        url.endsWith("/who-can-open") && now ? { access: now } : null,
      ),
    );
  });
  const copyLink = () => press("Copy link");
  const says = (title: string) =>
    waitFor(() =>
      expect(toast.success).toHaveBeenLastCalledWith(
        expect.objectContaining({ title }),
      ),
    );

  it.each([
    ["closed it", { isEnabled: false }, "Link copied. This form is closed"],
    [
      "made it private",
      { isPublic: false },
      "Link copied. Only people in your organization can open it",
    ],
  ])(
    "says who can open the form now, after a colleague %s",
    async (_, change, message) => {
      // Arrange
      await open({ isPublic: true, formIsEnabled: true });
      now = { ...openToAll, ...change };

      // Act
      await copyLink();

      // Assert
      await says(message);
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/share/42`,
      );
    },
  );

  it("shows in the header what it read", async () => {
    // Arrange
    await open({ isPublic: true });
    now = { ...openToAll, isPublic: false };

    // Act
    await copyLink();

    // Assert
    await screen.findByText("Private");
  });

  it.each([
    [
      "the API refuses",
      () => Promise.resolve(new Response(null, { status: 500 })),
    ],
    ["no answer comes", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("only says that the link was copied when %s", async (_, fails) => {
    // Arrange
    await open({ isPublic: true });
    const read = vi.fn(fails);
    vi.stubGlobal("fetch", read);
    vi.mocked(toast.success).mockClear();

    // Act
    await copyLink();
    await waitFor(() => expect(read).toHaveBeenCalled());
    await act(() => new Promise((resolve) => setTimeout(resolve)));

    // Assert
    expect(toast.success).toHaveBeenCalledOnce();
    await says("Link copied");
  });

  it("is there for someone who may not edit the form", async () => {
    // Arrange
    await open({ canEdit: false });

    // Act
    await copyLink();

    // Assert
    await says("Link copied");
  });
});

describe("Preview", () => {
  /** Next reads the address again after each history change. */
  const follow = (refresh: (next: Props) => void) => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab) searchParams.set("tab", tab);
    else searchParams.delete("tab");
    refresh({});
  };
  beforeEach(() => {
    window.history.replaceState(null, "", "/forms/42/design");
    onTestFinished(() => {
      searchParams.delete("tab");
      window.history.replaceState(null, "", "/");
    });
  });

  it("shows edits that are not saved yet, and goes back with the same button", async () => {
    // Arrange
    save.mockReturnValue(new Promise(() => {}));
    const { refresh } = await open();
    await retitle("Not saved");
    const before = button("Preview").getAttribute("aria-pressed");

    // Act
    await press("Preview");
    follow(refresh);

    // Assert
    const { preview, designer } = SURVEY_CREATOR_BUILT_IN_TAB;
    const shown = creator().getPlugin<
      ICreatorPlugin & { model: { survey: { title: string } } }
    >(preview).model.survey.title;
    expect(before).toBe("false");
    expect(creator().activeTab).toBe(preview);
    expect(shown).toBe("Not saved");
    expect(button("Preview").getAttribute("aria-pressed")).toBe("true");

    // Act
    const back = new Promise((resolve) =>
      window.addEventListener("popstate", resolve, { once: true }),
    );
    await press("Preview");
    await back;
    follow(refresh);

    // Assert
    expect(creator().activeTab).toBe(designer);
    expect(button("Preview").getAttribute("aria-pressed")).toBe("false");
  });

  it("is there for someone who may only look, and has no tab of its own", async () => {
    // Act
    await open({ canEdit: false });

    // Assert
    const { preview } = SURVEY_CREATOR_BUILT_IN_TAB;
    await press("Preview");
    expect(creator().activeTab).toBe(preview);
    expect(creator().tabs.find(({ id }) => id === preview)?.visible).toBe(
      false,
    );
  });

  it("names the panel that the Creator shows it in", async () => {
    // Act
    await open();

    // Assert: the Creator labels the panel with the id of its own, hidden, tab.
    const { preview } = SURVEY_CREATOR_BUILT_IN_TAB;
    expect(document.querySelectorAll(`#tab-${preview}`)).toHaveLength(1);
    expect(button("Preview").id).toBe(`tab-${preview}`);
  });
});

describe("edits that did not reach the server", () => {
  const mine = JSON.stringify(survey("Mine"));
  const NOTICE = /Restored your edits from .+ that were not saved\./;
  const notice = () => screen.findByText(NOTICE);
  const hasNotice = () => !!screen.queryByText(NOTICE);
  let page: ReturnType<typeof stubWebLocks>;

  beforeEach(async () => {
    page = stubWebLocks();
    localStorage.clear();
    await clear(createStore("form-draft-copies", "copies"));
    // The scope of a real designer: its organization, person and form.
    scope = JSON.stringify(["1", `person-${scopes}`, "42"]);
  });

  /** An earlier designer kept this edit on the device and then crashed. */
  async function crashWith(copy: Partial<DraftCopy> = {}) {
    const tab = await openTabCopy(scope, "Survey");
    const { version, contentHash } = opened;
    await tab.keep({ survey: mine, base: { version, contentHash }, ...copy });
    page.closePage();
  }
  const kept = () => unsavedFormsOf([`person-${scopes}`]);

  it("come back by themselves after a crash, and are saved once the canvas has shown them", async () => {
    // Arrange
    await crashWith();

    // Act
    await open();
    await sendNow();

    // Assert
    expect(creator().survey.title).toBe("Mine");
    await notice();
    // Not yet: a survey that crashes the browser must not reach the draft.
    expect(save).not.toHaveBeenCalled();
    await waitFor(() => expect(savedSurveys()).toEqual([survey("Mine")]));
    expect(save.mock.lastCall![1].version).toBe("3");
    await isSaved();
    await waitFor(async () => expect(await kept()).toEqual([]));
    expect(hasNotice()).toBe(true);
  });

  it("offer the JSON that could not be saved, and open it only when asked", async () => {
    // Arrange
    const broken = '{ "title": ';
    const { unmount } = await open();
    await typeJson(broken);
    await screen.findByText("JSON has errors. Not saved");
    unmount();
    await waitFor(async () => expect(await kept()).not.toEqual([]));
    page.closePage();
    window.history.replaceState(null, "", window.location.pathname);
    await open();
    await screen.findByText(/has an error and was not saved/);
    expect(creator().activeTab).not.toBe(SURVEY_CREATOR_BUILT_IN_TAB.json);

    // Act
    await press("Open it");

    // Assert
    await waitFor(() => expect(jsonText()).toBe(broken));
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    [
      "a question",
      [
        { type: "text", name: "q" },
        { type: "star-rating-grid", name: "stars" },
      ],
    ],
    [
      "a matrix column",
      [
        { type: "text", name: "q" },
        {
          type: "matrixdynamic",
          name: "m",
          columns: [{ name: "c", cellType: "star-rating-grid" }],
        },
      ],
    ],
  ])(
    "keep pasted JSON that is refused for %s of a type that could not be loaded",
    async (_, elements) => {
      // Arrange
      loadQuestionClasses.mockResolvedValue(null);
      const pasted = JSON.stringify({ pages: [{ name: "p", elements }] });
      const { unmount } = await open();
      await typeJson(pasted);
      await screen.findByText(
        /could not be loaded \(star-rating-grid\)\. Use Try again/,
      );

      // Act
      unmount();
      await waitFor(async () => expect(await kept()).not.toEqual([]));
      page.closePage();
      window.history.replaceState(null, "", window.location.pathname);
      await open();
      await screen.findByText(/has an error and was not saved/);
      await press("Open it");

      // Assert
      await waitFor(() => expect(jsonText()).toBe(pasted));
      await wait(PAST_THE_DELAY);
      expect(save).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalledWith(
        expect.stringContaining("did not reach the server"),
        expect.anything(),
      );
    },
  );

  it("offer the JSON again, and leave the tab alone, when the wait to open it is cancelled", async () => {
    // Arrange
    const broken = '{ "title": ';
    const { unmount } = await open();
    await typeJson(broken);
    await screen.findByText("JSON has errors. Not saved");
    unmount();
    await waitFor(async () => expect(await kept()).not.toEqual([]));
    page.closePage();
    window.history.replaceState(null, "", window.location.pathname);
    let failToLoad = () => {};
    vi.mocked(loadMonaco).mockReturnValueOnce(
      new Promise((_, reject) => {
        failToLoad = () => reject(new Error("no Monaco in jsdom"));
      }),
    );
    await open();
    await screen.findByText(/has an error and was not saved/);
    await press("Open it");
    await screen.findByRole("button", { name: "Cancel" });

    // Act
    await press("Cancel");

    // Assert
    expect(await screen.findByRole("button", { name: "Open it" })).toBeTruthy();
    await act(async () => failToLoad());
    await openJsonTab();
    expect(jsonText()).not.toBe(broken);
  });

  it("come back also when React opens the designer twice", async () => {
    // Arrange
    await crashWith();

    // Act
    render(<StrictMode>{designer({})}</StrictMode>);

    // Assert
    await notice();
    await waitFor(() => expect(creator().survey.title).toBe("Mine"));
  });

  it("are taken back out by Undo", async () => {
    // Arrange
    await crashWith();
    await open();
    await notice();

    // Act
    await press("Undo");

    // Assert
    expect(creator().survey.title).toBe("Draft");
    expect(hasNotice()).toBe(false);
    await waitFor(() => expect(savedSurveys().at(-1)).toEqual(survey("Draft")));
    await isSaved();
  });

  it("show in Preview, and Undo takes them out of it too", async () => {
    // Arrange
    await crashWith();
    await open();
    await notice();
    const { preview } = SURVEY_CREATOR_BUILT_IN_TAB;
    const previewed = () =>
      creator().getPlugin<
        ICreatorPlugin & { model: { survey: { title: string } } }
      >(preview).model.survey.title;

    // Act
    await press("Preview");

    // Assert
    await waitFor(() => expect(previewed()).toBe("Mine"));
    await press("Undo");
    await waitFor(() => expect(previewed()).toBe("Draft"));
  });

  it("show for a link to the preview", async () => {
    // Arrange
    await crashWith();
    const { pathname } = window.location;
    window.history.replaceState(null, "", `${pathname}?tab=preview`);
    searchParams.set("tab", "preview");
    onTestFinished(() => {
      window.history.replaceState(null, "", pathname);
      searchParams.delete("tab");
    });

    // Act
    await open();

    // Assert
    const { preview } = SURVEY_CREATOR_BUILT_IN_TAB;
    await notice();
    expect(creator().activeTab).toBe(preview);
    expect(
      creator().getPlugin<
        ICreatorPlugin & { model: { survey: { title: string } } }
      >(preview).model.survey.title,
    ).toBe("Mine");
  });

  it("can be undone also after they were saved", async () => {
    // Arrange
    await crashWith();
    await open();
    await isSaved();

    // Act
    await press("Undo");
    await autosave();

    // Assert
    expect(savedSurveys()).toEqual([survey("Mine"), survey("Draft")]);
    expect(save.mock.lastCall![1].version).toBe("4");
  });

  it("offer no Undo any more once the author goes on", async () => {
    // Arrange
    await crashWith();
    await open();
    await notice();

    // Act
    await retitle("Newer");

    // Assert
    expect(hasNotice()).toBe(false);
    await waitFor(() => expect(savedSurveys().at(-1)).toEqual(survey("Newer")));
  });

  it("keep an edit that is made just as Undo is pressed", async () => {
    // Arrange
    await crashWith();
    await open();
    await notice();

    // Act
    await act(async () => {
      creator().survey.title = "Newer";
      fireEvent.click(button("Undo"));
    });

    // Assert
    expect(creator().survey.title).toBe("Newer");
    await waitFor(() => expect(savedSurveys().at(-1)).toEqual(survey("Newer")));
  });

  it("stay when the author closes the notice", async () => {
    // Arrange
    await crashWith();
    await open();
    await notice();

    // Act
    await press("Dismiss");

    // Assert
    expect(hasNotice()).toBe(false);
    expect(creator().survey.title).toBe("Mine");
  });

  it("offer no Undo once they are being published", async () => {
    // Arrange
    await crashWith();
    await open();
    await isSaved();

    // Act
    await publish();

    // Assert
    await waitFor(() => expect(start).toHaveBeenCalled());
    expect(hasNotice()).toBe(false);
  });

  it("offer no Undo of what someone else has saved since", async () => {
    // Arrange
    await crashWith();
    await open();
    await isSaved();
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("9", "Theirs")),
    );

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    await waitFor(() => expect(creator().survey.title).toBe("Theirs"));
    expect(hasNotice()).toBe(false);
  });

  describe("while someone else is editing", () => {
    const { version, contentHash } = opened;
    const older = { version, contentHash };
    let hers: ReturnType<typeof draftOf>;
    const onHers = { version: "5", contentHash: "Theirs" };
    const ADA_EDITS = "Ada Lovelace is editing.";

    beforeEach(() => {
      // Just now by this test's clock: an older save is nobody editing.
      hers = draftOf("5", "Theirs", {
        lastModifiedBy: { kind: "user", userId: "7" },
        lastModifiedByName: "Ada Lovelace",
        lastModifiedAt: new Date().toISOString(),
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json(lastEditor(hers, Date.now()))),
      );
      vi.mocked(readDraftAction).mockResolvedValue(Result.success(hers));
    });

    async function visit(mayKeepCopies = true) {
      render(
        <BuiltInBrand>
          <TooltipProvider>
            <SharedDesigner
              formId="42"
              scope={scope}
              formName="Survey"
              draft={hers}
              editor={lastEditor(hers, Date.now())}
              myUserId="1"
              canEdit
              canPublish
              mayKeepCopies={mayKeepCopies}
            />
          </TooltipProvider>
        </BuiltInBrand>,
      );
      await waitFor(() =>
        expect(creator().survey.getQuestionByName("q")).toBeTruthy(),
      );
    }
    const canEditSoon = () =>
      waitFor(() => expect(creator().readOnly).toBe(false));

    it("opens for edits left on an older draft, asks which to keep, and goes on naming who edits", async () => {
      // Arrange
      await crashWith({ base: older });

      // Act
      await visit();

      // Assert
      await conflictDialog();
      expect(creator().survey.title).toBe("Mine");
      expect(creator().readOnly).toBe(false);
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(screen.getByText(ADA_EDITS)).toBeDefined();
      expect(save).not.toHaveBeenCalled();
    });

    it("still opens for them when the device answers slowly", async () => {
      // Arrange
      await crashWith({ base: onHers });
      const answer = navigator.locks.query.bind(navigator.locks);
      vi.spyOn(navigator.locks, "query").mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2_500));
        return answer();
      });

      // Act
      await visit();

      // Assert
      await waitFor(() => expect(creator().readOnly).toBe(false), {
        timeout: 4_000,
      });
    });

    it("opens for edits left on their draft, and restores them", async () => {
      // Arrange
      await crashWith({ base: onHers });

      // Act
      await visit();

      // Assert
      await notice();
      expect(creator().survey.title).toBe("Mine");
      expect(creator().readOnly).toBe(false);
      expect(screen.getByText(ADA_EDITS)).toBeDefined();
    });

    it.each([
      ["crashed a designer", async () => void (await openTabCopy(scope, "S"))],
      [
        "a newer Hub wrote",
        async () => {
          const device = createStore("form-draft-copies", "copies");
          const [entry] = (await keys<[kind: string]>(device)).filter(
            ([kind]) => kind === "tab",
          );
          await update<object>(entry, (old) => ({ ...old, format: 2 }), device);
        },
      ],
    ])("opens to offer a copy that %s", async (_, setAside) => {
      // Arrange
      await crashWith({ base: older });
      await setAside();
      page.closePage();

      // Act
      await visit();

      // Assert
      await screen.findByRole("button", { name: "Download my copy" });
      expect(creator().readOnly).toBe(false);
    });

    it("opens for a copy that the author wants tried again", async () => {
      // Arrange
      await crashWith({ base: older });
      const tab = await openTabCopy(scope, "Survey");
      expect(tab.found?.survey).toBe(mine);
      page.closePage();
      const device = createStore("form-draft-copies", "copies");
      const [[, , id]] = (
        await keys<[kind: string, scope: string, id: string]>(device)
      ).filter(([kind]) => kind === "tab");
      retryCopy(scope, id);

      // Act
      await visit();

      // Assert
      await conflictDialog();
      expect(creator().survey.title).toBe("Mine");
    });

    it("restores the edits when the author takes over before the device has answered", async () => {
      // Arrange
      await crashWith({ base: older });
      await visit();

      // Act
      const button = screen.queryByRole("button", { name: "Take over" });
      if (button) await act(async () => void fireEvent.click(button));

      // Assert
      await conflictDialog();
      expect(creator().survey.title).toBe("Mine");
    });

    it("tries again at the next check when the draft could not be read", async () => {
      // Arrange
      await crashWith({ base: older });
      vi.mocked(readDraftAction).mockResolvedValueOnce(Result.error("Down"));
      await visit();
      await waitFor(() => expect(readDraftAction).toHaveBeenCalledOnce());

      // Act
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });

      // Assert
      await canEditSoon();
    });

    it.each([
      ["this device keeps nothing", async () => {}, true],
      [
        "what it keeps is already saved",
        () => crashWith({ base: older, survey: hers.jsonData }),
        true,
      ],
      [
        "another tab holds the edits",
        async () => {
          const tab = await openTabCopy(scope, "Survey");
          await tab.keep({ survey: mine, base: older });
        },
        true,
      ],
      ["the device may keep no copies", () => crashWith(), false],
    ])("stays read-only when %s", async (_, arrange, mayKeepCopies) => {
      // Arrange
      await arrange();

      // Act
      await visit(mayKeepCopies);
      await wait(200);

      // Assert
      expect(creator().readOnly).toBe(true);
      expect(readDraftAction).not.toHaveBeenCalled();
    });
  });

  describe("and a draft that someone else saved meanwhile", () => {
    const theirs = draftOf("5", "Theirs");
    const { version, contentHash } = opened;
    const older = { version, contentHash };

    it("ask the author, who can keep their own", async () => {
      // Arrange
      await crashWith({ base: older });
      await open({ draft: theirs });
      await conflictDialog();
      expect(creator().survey.title).toBe("Mine");
      expect(save).not.toHaveBeenCalled();

      // Act
      await press("Save my version");

      // Assert
      await waitFor(() => expect(savedSurveys()).toEqual([survey("Mine")]));
      expect(save.mock.lastCall![1].version).toBe("5");
      await isSaved();
    });

    it("ask the author, who can take the other one", async () => {
      // Arrange
      await crashWith({ base: older });
      await open({ draft: theirs });
      await conflictDialog();

      // Act
      await press("Load the saved draft");

      // Assert
      await waitFor(() => expect(creator().survey.title).toBe("Theirs"));
      await isSaved();
      expect(save).not.toHaveBeenCalled();
      await waitFor(async () => expect(await kept()).toEqual([]));
    });

    it("ask again when the page was reloaded before the author chose", async () => {
      // Arrange
      await crashWith({ base: older });
      const { unmount } = await open({ draft: theirs });
      await conflictDialog();
      await wait(100);
      page.closePage();
      unmount();
      forgetUnsavedForTests();

      // Act
      await open({ draft: theirs });

      // Assert
      await conflictDialog();
      expect(creator().survey.title).toBe("Mine");
      expect(save).not.toHaveBeenCalled();
    });

    it.each([
      ["3", "5"],
      ["0", "3"],
    ])(
      "ask also when someone took the author's last save back, from version %s to %s",
      async (from, to) => {
        // Arrange
        const base = { ...older, version: from, baselineToken: "a".repeat(64) };
        await crashWith({ base, sentHash: "sent" });

        // Act
        await open({ draft: { ...opened, version: to } });

        // Assert
        await conflictDialog();
        expect(save).not.toHaveBeenCalled();
      },
    );

    it.each([
      ["the API only wrote a snapshot of the same draft", "3", "4"],
      ["a form without a draft was only published", "0", "0"],
      [
        "the first save never arrived and someone discarded the changes",
        "0",
        "2",
      ],
    ])("ask nothing when %s, with a save unanswered", async (_, from, to) => {
      // Arrange
      const base = { ...older, version: from, baselineToken: "a".repeat(64) };
      await crashWith({ base, sentHash: "sent" });

      // Act
      await open({
        draft: { ...opened, version: to, baselineToken: "b".repeat(64) },
      });

      // Assert
      await notice();
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("ask nothing after a plain crash, when a save was sent but never arrived", async () => {
      // Arrange
      await crashWith({ sentHash: "sent" });

      // Act
      await open();

      // Assert
      await notice();
      expect(screen.queryByRole("alertdialog")).toBeNull();
      await waitFor(() => expect(savedSurveys()).toEqual([survey("Mine")]));
    });

    it("ask nothing when the other draft is the author's own last save, whose answer was lost", async () => {
      // Arrange
      const sentHash = await writerHash(theirs.jsonData);
      await crashWith({ base: older, sentHash });

      // Act
      await open({ draft: theirs });

      // Assert
      await notice();
      expect(screen.queryByRole("alertdialog")).toBeNull();
      await waitFor(() => expect(savedSurveys()).toEqual([survey("Mine")]));
      expect(save.mock.lastCall![1].version).toBe("5");
    });
  });

  it("are not brought up when the server has them after all", async () => {
    // Arrange
    await crashWith({ survey: opened.jsonData });

    // Act
    await open();

    // Assert
    await waitFor(async () => expect(await kept()).toEqual([]));
    expect(hasNotice()).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it("are kept on the device until the server has them", async () => {
    // Arrange
    await open();
    const answer = holdNextSave();

    // Act
    await retitle("Edited");

    // Assert
    await waitFor(async () =>
      expect(await kept()).toEqual([{ formId: "42", name: "Survey" }]),
    );
    await sendNow();
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(await kept()).toHaveLength(1);
    await answer();
    await isSaved();
    await waitFor(async () => expect(await kept()).toEqual([]));
  });

  it("are neither kept nor brought back where no copy may be kept", async () => {
    // Arrange
    await crashWith();
    save.mockReturnValue(new Promise(() => {}));

    // Act
    await open({ mayKeepCopies: false });
    await retitle("Edited");
    await wait(100);

    // Assert
    expect(hasNotice()).toBe(false);
    page.closePage();
    const { found } = await openTabCopy(scope, "Survey");
    expect(found?.survey).toBe(mine);
  });

  it("wait for the next designer when this one closed before it opened", async () => {
    // Arrange
    await crashWith();
    render(designer({})).unmount();

    // Act
    await open();

    // Assert
    await notice();
  });

  it("are left alone after they once crashed the designer", async () => {
    // Arrange
    await crashWith();
    // The first restore ends with its page, before the canvas has shown it for long.
    await openTabCopy(scope, "Survey");
    page.closePage();

    // Act
    await open();

    // Assert
    expect(creator().survey.title).toBe("Draft");
    expect(hasNotice()).toBe(false);
    expect(await kept()).toHaveLength(1);
  });

  describe("and break the page", () => {
    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => {});
    });

    it.each([
      [
        "as they are put on the canvas",
        () => {
          const clone = structuredClone;
          vi.stubGlobal("structuredClone", (json: { title?: string }) => {
            if (json.title === "Mine") throw new Error("Broken survey");
            return clone(json);
          });
        },
      ],
      [
        "as the canvas is drawn again",
        () => {
          mounted.breaksOn = "Mine";
        },
      ],
    ])(
      "%s, never reach the draft and are not tried again",
      async (_, breaks) => {
        // Arrange
        await crashWith();
        breaks();

        // Act
        const { unmount, rerender } = render(
          <ErrorPage>{designer({})}</ErrorPage>,
        );
        await waitFor(() => {
          rerender(<ErrorPage>{designer({})}</ErrorPage>);
          screen.getByText("Error page");
        });
        await sendNow();
        await wait(PAST_THE_DELAY);

        // Assert
        expect(save).not.toHaveBeenCalled();
        expect(await kept()).toHaveLength(1);
        unmount();
        await open();
        expect(creator().survey.title).toBe("Draft");
        expect(hasNotice()).toBe(false);
        expect(save).not.toHaveBeenCalled();
      },
    );
  });

  it("come back the next time when the page failed before the canvas had them", async () => {
    // Arrange
    vi.spyOn(console, "error").mockImplementation(() => {});
    await crashWith();
    loadQuestionClasses.mockReturnValue(new Promise(() => {}));
    const page = () => <ErrorPage>{designer({})}</ErrorPage>;
    const { rerender, unmount } = render(page());
    await wait(200);
    expect(mounted.creator).toBeUndefined();

    // Act
    vi.mocked(useFormAssistant).mockImplementation(() => {
      throw new Error("The editor did not load.");
    });
    rerender(page());
    screen.getByText("Error page");
    unmount();
    await wait(PAST_THE_DELAY);

    // Assert
    expect(save).not.toHaveBeenCalled();
    assistant();
    loadQuestionClasses.mockResolvedValue([]);
    await open();
    await notice();
  });

  describe("and an author who leaves before the canvas has shown them for long", () => {
    beforeEach(() => {
      const { href } = window.location;
      onTestFinished(() => window.history.replaceState(null, "", href));
    });
    const leave = async (unmount: () => void) => {
      window.history.replaceState(null, "", "/forms/42");
      unmount();
      await wait(PAST_THE_DELAY);
    };

    it("stay on the device, unsent, and come back the next time", async () => {
      // Arrange
      await crashWith();
      const { unmount } = await open();

      // Act
      await leave(unmount);

      // Assert
      expect(save).not.toHaveBeenCalled();
      await open();
      await notice();
      expect(creator().survey.title).toBe("Mine");
    });

    it("are saved with an edit made on top of them", async () => {
      // Arrange
      await crashWith();
      const { unmount } = await open();
      await retitle("Newer");

      // Act
      await leave(unmount);

      // Assert
      expect(savedSurveys().at(-1)).toEqual(survey("Newer"));
      await waitFor(async () => expect(await kept()).toEqual([]));
    });
  });

  it("cannot be published before the device was asked for them", async () => {
    // Arrange
    const { promise, resolve } = Promise.withResolvers<void>();
    const { locks } = navigator;
    vi.stubGlobal("navigator", {
      onLine: true,
      userAgent: "test",
      locks: {
        request: (...args: Parameters<typeof locks.request>) =>
          promise.then(() => locks.request(...args)),
      },
    });
    render(designer({}));

    // Act
    await publish();

    // Assert
    expect(start).not.toHaveBeenCalled();
    resolve();
    await screen.findByText("Canvas");
  });

  it("keep a custom question that this browser did not load", async () => {
    // Arrange
    const elements = [
      { type: "text", name: "q" },
      { type: "star-rating-grid", name: "stars" },
    ];
    const restored = { title: "Mine", pages: [{ name: "p", elements }] };
    await crashWith({ survey: JSON.stringify(restored) });

    // Act
    loadQuestionClasses.mockResolvedValue(null);
    await open();
    await wait(PAST_THE_DELAY);
    await sendNow();
    await wait(PAST_THE_DELAY);

    // Assert
    expect(creator().readOnly).toBe(true);
    expect(savedSurveys()).toEqual([restored]);
  });

  it("are deleted with the changes that the author discards", async () => {
    // Arrange
    await crashWith();
    const published = draftOf("3", "Draft", {
      activeNumber: 4,
      liveTargetToken: "c".repeat(64),
    });
    vi.mocked(readDraftAction).mockResolvedValue(Result.success(published));
    vi.mocked(discardDraftAction).mockResolvedValue({
      kind: "saved",
      head: draftOf("4", "Live", { hasUnpublishedChanges: false }),
    });
    vi.stubGlobal("fetch", (url: string) =>
      url.includes("running-publication")
        ? Promise.resolve(Response.json(null))
        : new Promise(() => {}),
    );
    // It once crashed the designer, so it stays on the device.
    await openTabCopy(scope, "Survey");
    page.closePage();
    await open({ draft: published });
    expect(await kept()).toHaveLength(1);

    // Act
    await openDraftMenu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: /Discard/ }));
    });
    await press("Discard changes");

    // Assert
    await waitFor(() => expect(creator().survey.title).toBe("Live"));
    await waitFor(async () => expect(await kept()).toEqual([]));
    expect(
      screen.queryByText(/The designer stopped while showing them/),
    ).toBeNull();
  });

  describe("but are not restored by themselves", () => {
    const CRASHED = /The designer stopped while showing them/;
    const NEWER =
      /A newer version of the Hub kept edits from .+ on this device/;

    /** Its first restore ends with its page, before the canvas has shown it for long. */
    async function crashedOnRestore() {
      await crashWith();
      await openTabCopy(scope, "Survey");
      page.closePage();
    }
    async function keptByNewerHub() {
      await crashWith();
      const device = createStore("form-draft-copies", "copies");
      const [entry] = (await keys<[kind: string]>(device)).filter(
        ([kind]) => kind === "tab",
      );
      await update<object>(entry, (old) => ({ ...old, format: 2 }), device);
    }
    const textOf = (copy: Blob) =>
      new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsText(copy);
      });

    it("can be downloaded after they crashed the designer, as often as needed", async () => {
      // Arrange
      await crashedOnRestore();
      const copies = catchDownloads();
      await open();
      await screen.findByText(CRASHED);

      // Act
      await press("Download my copy");
      await press("Download my copy");

      // Assert
      await waitFor(() => expect(copies).toHaveLength(2));
      expect(await textOf(copies[1])).toBe(mine);
      expect(await kept()).toHaveLength(1);
      expect(save).not.toHaveBeenCalled();
    });

    it("are tried once more when the author asks, after the page loads again", async () => {
      // Arrange
      await crashedOnRestore();
      await open();
      await screen.findByText(CRASHED);

      // Act
      await press("Try again");

      // Assert
      await waitFor(() => expect(reloadPage).toHaveBeenCalledOnce());
      window.dispatchEvent(new Event("pagehide"));
      page.closePage();
      const next = await openTabCopy(scope, "Survey");
      expect(next.found?.survey).toBe(mine);
    });

    it("are not tried by a later reload when the author stayed on the page", async () => {
      // Arrange
      // A crashed page hears no more events; jsdom's one window would.
      const listen = vi.spyOn(window, "addEventListener").mockReturnValue();
      await crashedOnRestore();
      listen.mockRestore();
      await open();
      await screen.findByText(CRASHED);
      await press("Try again");
      await waitFor(() => expect(reloadPage).toHaveBeenCalledOnce());

      // Act: the browser asks, and the author stays.
      // The designer's guard listens only from the edit on, so after the mark's.
      const ask = (event: Event) => event.preventDefault();
      window.addEventListener("beforeunload", ask);
      window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
      window.removeEventListener("beforeunload", ask);
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
      window.dispatchEvent(new Event("pointerdown"));
      window.dispatchEvent(new Event("pagehide"));
      page.closePage();
      const next = await openTabCopy(scope, "Survey");

      // Assert
      expect(next.found).toBeUndefined();
      expect(next.setAside).toHaveLength(1);
    });

    it("are still tried when the author clicks while a slow server answers the reload", async () => {
      // Arrange
      // A crashed page hears no more events; jsdom's one window would.
      const listen = vi.spyOn(window, "addEventListener").mockReturnValue();
      await crashedOnRestore();
      listen.mockRestore();
      await open();
      await screen.findByText(CRASHED);
      await press("Try again");
      await waitFor(() => expect(reloadPage).toHaveBeenCalledOnce());

      // Act
      window.dispatchEvent(new Event("pointerdown"));
      window.dispatchEvent(new Event("pagehide"));
      page.closePage();
      const next = await openTabCopy(scope, "Survey");

      // Assert
      expect(next.found?.survey).toBe(mine);
    });

    it("are not tried when an edit made during the lookup is not saved", async () => {
      // Arrange
      await crashedOnRestore();
      await open();
      await screen.findByText(CRASHED);
      let found!: () => void;
      const lookup = new Promise<void>((resolve) => (found = resolve));
      vi.mocked(isSetAside).mockImplementationOnce(async () => {
        await lookup;
        return true;
      });
      save.mockResolvedValue({ kind: "offline", message: "No connection." });

      // Act
      await press("Try again");
      await retitle("Unsent");
      await act(async () => found());

      // Assert
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(reloadPage).not.toHaveBeenCalled();
    });

    it("are tried without a warning about an edit that was just saved", async () => {
      // Arrange
      await crashedOnRestore();
      await open();
      await screen.findByText(CRASHED);
      let isWarned: boolean | undefined;
      vi.mocked(reloadPage).mockImplementationOnce(() => {
        const leaving = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(leaving);
        isWarned = leaving.defaultPrevented;
      });
      await retitle("Sent first");

      // Act
      await press("Try again");

      // Assert
      await waitFor(() => expect(reloadPage).toHaveBeenCalledOnce());
      expect(isWarned).toBe(false);
    });

    it("are not tried while an edit on screen is not saved: the reload would leave it behind", async () => {
      // Arrange
      await crashedOnRestore();
      await open();
      await screen.findByText(CRASHED);
      save.mockResolvedValue({ kind: "offline", message: "No connection." });
      await retitle("Unsent");

      // Act
      await press("Try again");

      // Assert
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(reloadPage).not.toHaveBeenCalled();
    });

    it("are not tried when their copy cannot be claimed", async () => {
      // Arrange
      await crashedOnRestore();
      await open();
      await screen.findByText(CRASHED);
      await clear(createStore("form-draft-copies", "copies"));

      // Act
      await press("Try again");

      // Assert
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(reloadPage).not.toHaveBeenCalled();
      expect(screen.getByText(CRASHED)).toBeTruthy();
    });

    it("can only be downloaded when a newer Hub wrote them", async () => {
      // Arrange
      await keptByNewerHub();
      const copies = catchDownloads();
      await open();
      await screen.findByText(NEWER);

      // Act
      await press("Download my copy");

      // Assert
      await waitFor(() => expect(copies).toHaveLength(1));
      expect(await textOf(copies[0])).toBe(mine);
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
      expect(await kept()).toHaveLength(1);
    });

    it("say when their copy is gone, and take the notice away", async () => {
      // Arrange
      await crashedOnRestore();
      const copies = catchDownloads();
      await open();
      await screen.findByText(CRASHED);
      await clear(createStore("form-draft-copies", "copies"));

      // Act
      await press("Download my copy");

      // Assert
      await waitFor(() => expect(screen.queryByText(CRASHED)).toBeNull());
      expect(toast.error).toHaveBeenCalledWith(
        "That copy is no longer on this device.",
      );
      expect(copies).toEqual([]);
    });

    it("are no longer offered once the author dismisses the notice", async () => {
      // Arrange
      await crashedOnRestore();
      await open();
      await screen.findByText(CRASHED);

      // Act
      await press("Dismiss");

      // Assert
      expect(screen.queryByText(CRASHED)).toBeNull();
      expect(await kept()).toHaveLength(1);
    });
  });

  it("are said to be only in this tab when the device cannot keep them", async () => {
    // Arrange
    await open();
    save.mockResolvedValue({ kind: "offline", message: "No connection." });
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    // Act
    await retitle("Edited");
    await sendNow();

    // Assert
    await screen.findByText(/No connection\. Not kept on this device$/);
  });
});

describe("when custom questions cannot be loaded", () => {
  const notice = () =>
    screen.findByText(/^Custom questions could not be loaded/);

  it("opens a form without them for editing, and says so", async () => {
    // Arrange
    loadQuestionClasses.mockResolvedValue(null);

    // Act
    await open();
    await retitle("Edited");
    await autosave();

    // Assert
    expect(await notice()).toBeTruthy();
    expect(button("Try again")).toBeTruthy();
    expect(savedSurveys()).toEqual([survey("Edited")]);
  });

  /** A survey with a custom question that this browser has not registered. */
  const withUnknown = (title: string) => ({
    title,
    pages: [
      {
        name: "p",
        elements: [
          { type: "text", name: "q" },
          { type: "star-rating-grid", name: "stars" },
        ],
      },
    ],
  });
  const unknownDraft = (version: string, title: string) =>
    draftOf(version, title, {
      jsonData: JSON.stringify(withUnknown(title)),
    });
  const viewOnly = () =>
    screen.findByText(/\(star-rating-grid\), so it cannot be edited/);

  it("opens a form with one of them to look at only, and saves nothing from it", async () => {
    // Arrange
    loadQuestionClasses.mockResolvedValue(null);

    // Act
    await open({ draft: unknownDraft("3", "Draft") });
    await retitle("Edited");
    await sendNow();
    await wait(PAST_THE_DELAY);

    // Assert
    expect(await viewOnly()).toBeTruthy();
    expect(creator().readOnly).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it("locks when a colleague's draft brings one, and unlocks when a later one has none", async () => {
    // Arrange
    loadQuestionClasses.mockResolvedValue(null);
    await open();
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(unknownDraft("4", "Theirs")),
    );

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(creator().readOnly).toBe(true));
    vi.mocked(readDraftAction).mockResolvedValue(
      Result.success(draftOf("5", "Fixed")),
    );
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    // Assert
    await waitFor(() => expect(creator().readOnly).toBe(false));
    expect(creator().survey.title).toBe("Fixed");
    expect(screen.queryByText(/star-rating-grid/)).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("brings the question and its toolbox item back on Try again, and saves nothing", async () => {
    // Arrange
    loadQuestionClasses.mockResolvedValueOnce(null);
    loadQuestionClasses.mockImplementation(async () =>
      initializeCustomQuestions([
        JSON.stringify({
          name: "star-rating-grid",
          title: "Stars",
          questionJSON: { type: "rating" },
        }),
      ]),
    );
    await open({ draft: unknownDraft("3", "Draft") });
    await viewOnly();

    // Act
    await act(async () => {
      fireEvent.click(button("Try again")!);
    });
    await wait(PAST_THE_DELAY);

    // Assert
    expect(creator().survey.getQuestionByName("stars")).toBeTruthy();
    expect(creator().toolbox.getItemByName("star-rating-grid")).toBeTruthy();
    expect(creator().readOnly).toBe(false);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(save).not.toHaveBeenCalled();
    ComponentCollection.Instance.remove("star-rating-grid");
  });

  it("does not save pasted JSON that brings one", async () => {
    // Arrange
    await open();

    // Act
    await typeJson(JSON.stringify(withUnknown("Pasted")));
    await wait(PAST_THE_DELAY);

    // Assert
    expect(await screen.findByText("JSON has errors. Not saved")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it("names them for pasted JSON, keeps the text, and saves it after Try again", async () => {
    // Arrange: its own type, since a name stays in the Hub's registry after a test removes it.
    loadQuestionClasses.mockResolvedValueOnce(null);
    loadQuestionClasses.mockImplementation(async () =>
      initializeCustomQuestions([
        JSON.stringify({
          name: "pasted-stars",
          title: "Stars",
          questionJSON: { type: "rating" },
        }),
      ]),
    );
    const pasted = JSON.stringify({
      title: "Pasted",
      pages: [
        { name: "p", elements: [{ type: "pasted-stars", name: "stars" }] },
      ],
    });
    await open();
    await typeJson(pasted);
    await screen.findByText(
      "Not saved. Custom questions could not be loaded (pasted-stars). Use Try again.",
    );

    // Act
    await act(async () => {
      fireEvent.click(button("Try again")!);
    });

    // Assert
    // The tab's pause, then the autosave's; a loaded machine takes longer than both.
    for (let tries = 0; tries < 30 && !save.mock.calls.length; tries++) {
      await wait(500);
    }
    expect(JSON.stringify(savedSurveys())).toContain("pasted-stars");
    expect(jsonText()).toBe(pasted);
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    ComponentCollection.Instance.remove("pasted-stars");
  }, 30_000);

  it("stops naming them once Try again loads them, though the text is still refused", async () => {
    // Arrange: no custom question has this type.
    loadQuestionClasses.mockResolvedValueOnce(null);
    loadQuestionClasses.mockResolvedValue([]);
    const pasted = JSON.stringify(withUnknown("Pasted"));
    await open();
    await typeJson(pasted);
    await screen.findByText(/could not be loaded \(star-rating-grid\)/);

    // Act
    await act(async () => {
      fireEvent.click(button("Try again")!);
    });
    await wait(PAST_THE_DELAY);

    // Assert
    expect(await screen.findByText("JSON has errors. Not saved")).toBeTruthy();
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    expect(jsonText()).toBe(pasted);
    expect(save).not.toHaveBeenCalled();
  });

  it("neither sends it to the assistant nor takes an answer", async () => {
    // Arrange
    loadQuestionClasses.mockResolvedValue(null);
    assistant();
    const view = await open({ draft: unknownDraft("3", "Draft") });
    await viewOnly();

    // Act
    await ask("Add a page");
    assistant(survey("Answer"));
    await act(async () => view.refresh({}));
    await press("Replace my edits");
    await wait(PAST_THE_DELAY);

    // Assert
    expect(sendPrompt).not.toHaveBeenCalled();
    expect(creator().survey.title).toBe("Draft");
    expect(creator().readOnly).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it("does not take an answer that brings one", async () => {
    // Arrange
    loadQuestionClasses.mockResolvedValue(null);
    assistant();
    const view = await open();
    await ask("Add a page");
    assistant(JSON.parse(unknownDraft("9", "Answer").jsonData));

    // Act
    await act(async () => view.refresh({}));
    await wait(PAST_THE_DELAY);

    // Assert
    expect(creator().survey.title).not.toBe("Answer");
    expect(creator().readOnly).toBe(false);
    expect(vi.mocked(toast.error).mock.lastCall![0]).toMatch(/not loaded/);
  });

  it("leaves a type that is unknown after a successful load as it was: editable", async () => {
    // Act
    await open({ draft: unknownDraft("3", "Draft") });
    await retitle("Edited");
    await autosave();

    // Assert
    expect(creator().readOnly).toBe(false);
    expect(screen.queryByText(/star-rating-grid/)).toBeNull();
    expect(savedSurveys()).toHaveLength(1);
  });

  it("says when Try again fails too", async () => {
    // Arrange
    loadQuestionClasses.mockResolvedValue(null);
    await open();
    await notice();

    // Act
    await act(async () => {
      fireEvent.click(button("Try again"));
    });

    // Assert
    expect(screen.getByText("Still could not be loaded.")).toBeTruthy();
  });

  it("does not unlock a viewer", async () => {
    // Act
    await open({ canEdit: false, draft: draftOf("3", "Draft") });

    // Assert
    expect(creator().readOnly).toBe(true);
  });
});

describe("on a phone", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(width < 48rem)",
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });
  afterEach(() => {
    details.isLost = false;
  });
  const openMore = () => openDraftMenu();
  const item = (name: string | RegExp) =>
    screen.getByRole("menuitem", { name });

  it.each([
    ["saved changes", {}, "Draft changes"],
    [
      "a form never published",
      { awaitsFirstPublish: true },
      "Not published yet",
    ],
    [
      "a live form with nothing new",
      { draft: draftOf("3", "Draft", { hasUnpublishedChanges: false }) },
      "Up to date",
    ],
    ["a viewer", { canEdit: false }, "View only · Unpublished changes"],
  ])("says the state of %s in words", async (_, props, words) => {
    // Arrange & Act
    await open(props);

    // Assert
    screen.getByText(words);
  });

  it("keeps the draft and live times and the other actions in the menu", async () => {
    // Arrange
    theme("1", "saved");
    await open();

    // Act
    await openMore();

    // Assert
    await screen.findByText("Live");
    screen.getByText("Draft");
    item("Copy link");
    item(/View changes/);
    item(/Discard changes/);
  });

  it("offers a viewer the menu with Copy link and no draft actions", async () => {
    // Arrange
    await open({ canEdit: false });

    // Act
    await openMore();

    // Assert
    await screen.findByRole("menuitem", { name: "Copy link" });
    expect(screen.queryByRole("menuitem", { name: /Discard/ })).toBeNull();
  });

  it("keeps Retry and the copy within reach when a save fails", async () => {
    // Arrange
    save.mockRejectedValue(new Error("offline"));
    await open();
    await retitle("Mine");
    await sendNow();

    // Act
    await openMore();

    // Assert
    await screen.findByRole("menuitem", { name: "Retry" });
    item("Download my copy");
  });

  it("keeps Retry, the copy and Copy link when the details cannot be loaded", async () => {
    // Arrange
    details.isLost = true;
    save.mockRejectedValue(new Error("offline"));
    await open();
    await retitle("Mine");
    await sendNow();

    // Act
    await openMore();

    // Assert
    await screen.findByRole("menuitem", { name: "Retry" });
    item("Download my copy");
    item("Copy link");
  });

  it("gives a viewer Copy link when the details cannot be loaded", async () => {
    // Arrange
    details.isLost = true;
    await open({ canEdit: false });

    // Act
    await openMore();

    // Assert
    await screen.findByRole("menuitem", { name: "Copy link" });
  });

  it("says why a blocked Publish does nothing, when it is tapped", async () => {
    // Arrange
    await open({ canPublish: false });

    // Act
    await press("Publish");

    // Assert
    expect(toast.info).toHaveBeenCalledWith(
      "You don't have permission to publish this form.",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not call the draft saved in the menu when it is not", async () => {
    // Arrange
    save.mockRejectedValue(new Error("offline"));
    await open();
    await retitle("Mine");
    await sendNow();

    // Act
    await openMore();

    // Assert
    await screen.findByRole("menuitem", { name: "Retry" });
    expect(screen.queryByText(/^Saved /)).toBeNull();
  });

  it("keeps Preview, Publish and the menu while the form is renamed", async () => {
    // Arrange
    await open();

    // Act
    fireEvent.click(screen.getByTitle("Survey"));

    // Assert
    const actions = screen.getByRole("button", { name: "Draft actions" });
    expect(actions.closest(".max-md\\:hidden")).toBeNull();
  });

  it("saves a changed theme from the menu, once while it is saving", async () => {
    // Arrange
    theme("1", "saved");
    const saveTheme = vi.fn(() => new Promise<ThemeSaveOutcome>(() => {}));
    vi.mocked(useThemeManagement).mockReturnValue({
      ...vi.mocked(useThemeManagement)({} as never),
      saveThemeHandler: saveTheme,
      isThemeDirty: true,
    });
    await open();

    // Act
    await openMore();
    await act(async () => {
      fireEvent.click(
        await screen.findByRole("menuitem", { name: "Save theme" }),
      );
    });
    await openMore();

    // Assert
    await screen.findByRole("menuitem", { name: "Copy link" });
    expect(screen.queryByRole("menuitem", { name: "Save theme" })).toBeNull();
    expect(saveTheme).toHaveBeenCalledOnce();
  });

  it("copies the form's link from the menu", async () => {
    // Arrange
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await open();

    // Act
    await openMore();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Copy link" }));

    // Assert
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/share/42`,
      ),
    );
  });
});
