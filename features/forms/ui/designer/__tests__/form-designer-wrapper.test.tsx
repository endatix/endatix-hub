import {
  act,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type {
  SurveyCreatorModel,
  TabJsonEditorBasePlugin,
} from "survey-creator-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { readDraftAction } from "@/features/forms/edit-draft/read-draft.action";
import { saveDraftAction } from "@/features/forms/edit-draft/save-draft.action";
import {
  readPublicationAction,
  startPublicationAction,
} from "@/features/forms/publish-form/publication.action";
import { useFormAssistant } from "@/features/forms/use-cases/design-form/form-assistant.context";
import { useThemeManagement } from "@/features/themes/manage-theme-editor";
import { updateFormThemeAction } from "@/features/themes/update-form-theme";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  FormPublication,
  PublicationFinding,
} from "@/lib/endatix-api/forms/publication-types";
import { Result } from "@/lib/result";
import { SURVEY_CREATOR_BUILT_IN_TAB } from "@/lib/survey-js";
import { BuiltInBrand } from "@/test/render-with-brand";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
// The designer imports the editor on demand; loading it here keeps that out of the first test.
import "@/features/forms/ui/editor/form-editor";
import FormDesignerWrapper from "../form-designer-wrapper";

const mounted = vi.hoisted(() => ({ creator: undefined as unknown }));
const push = vi.hoisted(() => vi.fn());
const sendPrompt = vi.hoisted(() => vi.fn());
const searchParams = vi.hoisted(() => new URLSearchParams());

vi.mock("@/components/ui/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
// Without Monaco the JSON tab opens the Creator's textarea, which jsdom can run.
vi.mock("@/lib/monaco/load-monaco", () => ({
  loadedMonaco: () => undefined,
  loadMonaco: () => Promise.reject(new Error("no Monaco in jsdom")),
  preloadMonaco: () => undefined,
  warmMonaco: () => undefined,
}));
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
const creator = () => mounted.creator as SurveyCreatorModel;
const save = vi.mocked(saveDraftAction);
const start = vi.mocked(startPublicationAction);

const theme = (currentThemeId?: string, isSaved = true) =>
  vi.mocked(useThemeManagement).mockReturnValue({
    saveThemeHandler: async () => isSaved,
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
        formName="Survey"
        draft={opened}
        canEdit
        canPublish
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
  return { refresh: (next: Props) => view.rerender(designer(next)) };
}
const retitle = (title: string) =>
  act(async () => {
    creator().survey.title = title;
  });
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
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(button(name));
  });
/** Publishes from the header's button through the confirmation. */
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
  save.mock.calls.map(([, , json]) => JSON.parse(json));
/** Whether closing the tab now would ask first. */
function leavingAsks() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

// A publication is polled every two seconds, and a loaded CI runner is slow.
configure({ asyncUtilTimeout: 6000 });

beforeEach(() => {
  stubResizeObserver();
  mounted.creator = undefined;
  theme();
  vi.mocked(useFormAssistant).mockReturnValue({
    isAssistantEnabled: false,
  } as never);
  vi.mocked(updateFormThemeAction).mockResolvedValue(Result.success(undefined));
  save.mockImplementation(async (_, { version }, jsonData) => ({
    kind: "saved",
    head: draftOf(`${Number(version) + 1}`, JSON.parse(jsonData).title),
  }));
  sendPrompt.mockResolvedValue({});
  start.mockResolvedValue({ kind: "run", run: publication({}) });
  publishEndsWith(live());
  vi.mocked(readDraftAction).mockResolvedValue(
    Result.success(draftOf("3", "Draft", { hasUnpublishedChanges: false })),
  );
});

describe("Save", () => {
  it("writes the draft only when the author presses Save, on the version it read", async () => {
    // Arrange
    await open();
    expect(creator().survey.title).toBe("Draft");

    // Act
    await retitle("Edited");
    expect(leavingAsks()).toBe(true);
    expect(save).not.toHaveBeenCalled();
    await press("Save");

    // Assert
    expect(save).toHaveBeenCalledExactlyOnceWith(
      "42",
      { version: "3", baselineToken: undefined },
      JSON.stringify(survey("Edited")),
    );
    expect(leavingAsks()).toBe(false);
    expect(screen.getByText("Unpublished changes")).toBeTruthy();
    expect(start).not.toHaveBeenCalled();
    expect(updateFormThemeAction).not.toHaveBeenCalled();
  });

  it("saves text the JSON tab has not applied yet", async () => {
    // Arrange
    await open();
    await typeJson(JSON.stringify(survey("Typed")));

    // Act
    await press("Save");

    // Assert
    expect(savedSurveys()).toEqual([survey("Typed")]);
    expect(leavingAsks()).toBe(false);
  });

  it("keeps an edit made while the save was running unsaved", async () => {
    // Arrange
    await open();
    await retitle("First");
    let answer!: () => void;
    save.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () => resolve({ kind: "saved", head: draftOf("4", "First") });
      }),
    );
    await press("Save");

    // Act
    await retitle("Second");
    await act(async () => answer());

    // Assert
    expect(leavingAsks()).toBe(true);
    await press("Save");
    expect(save.mock.lastCall![1].version).toBe("4");
    expect(savedSurveys()).toEqual([survey("First"), survey("Second")]);
  });

  it("waits for a save that is still running, then saves on the version it returned", async () => {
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
    await retitle("Second");
    await act(async () => fireEvent.click(screen.getByText("Save")));
    expect(save).toHaveBeenCalledOnce();

    // Act
    await act(async () => answer());

    // Assert
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.lastCall![1].version).toBe("4");
    expect(start.mock.lastCall![1].version).toBe("4");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("is disabled and says why without the permission to edit", async () => {
    // Act
    await open({ canEdit: false });
    fireEvent.focus(button("Save").parentElement!);

    // Assert
    expect(button("Save").hasAttribute("disabled")).toBe(true);
    await screen.findAllByText("You don't have permission to edit this form.");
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
    await press("Save");
    expect(save.mock.lastCall![1].version).toBe("3");
  });

  it("keeps the edits and does not say Saved when the save fails", async () => {
    // Arrange
    await open();
    await retitle("Edited");
    save.mockRejectedValueOnce(new Error("offline"));

    // Act
    await press("Save");

    // Assert
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
    expect(screen.queryByText("Saved")).toBeNull();
    expect(leavingAsks()).toBe(true);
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
    await press("Save");

    // Assert
    expect(savedSurveys()[0].pages[0].elements).toEqual([
      { ...question, title: { default: image(20), fr: "Carte" } },
    ]);
  });
});

describe("a draft saved elsewhere", () => {
  const theirs = draftOf("9", "Theirs");
  const conflictOnce = () =>
    save.mockResolvedValueOnce({ kind: "conflict", head: theirs });

  it("keeps the edits on screen, and conflicts again after Keep editing", async () => {
    // Arrange
    await open();
    await retitle("Mine");
    conflictOnce();
    await press("Save");
    screen.getByRole("alertdialog", { name: "The draft changed elsewhere" });

    // Act
    await press("Keep editing");
    await press("Save");

    // Assert
    expect(creator().survey.title).toBe("Mine");
    expect(save.mock.calls.map(([, { version }]) => version)).toEqual([
      "3",
      "3",
    ]);
  });

  it("replaces exactly the version the dialog was about", async () => {
    // Arrange
    await open();
    await retitle("Mine");
    conflictOnce();
    await press("Save");

    // Act
    await press("Save my version");

    // Assert
    expect(save.mock.lastCall![1].version).toBe("9");
    expect(savedSurveys()[1]).toEqual(survey("Mine"));
    expect(leavingAsks()).toBe(false);
  });

  it("loads the saved draft over the canvas, and saves on top of it", async () => {
    // Arrange
    await open();
    await retitle("Mine");
    conflictOnce();
    await press("Save");

    // Act
    await press("Load the saved draft");

    // Assert
    expect(creator().survey.title).toBe("Theirs");
    expect(leavingAsks()).toBe(false);
    await retitle("Next");
    await press("Save");
    expect(save.mock.lastCall![1].version).toBe("9");
    expect(savedSurveys()[1]).toEqual(survey("Next"));
  });

  it("does not save the JSON tab's old text over the draft the author chose", async () => {
    // Arrange
    await open();
    await typeJson(JSON.stringify(survey("Typed")));
    conflictOnce();
    await press("Save");

    // Act
    await press("Load the saved draft");

    // Assert
    expect(creator().JSON).toEqual(survey("Theirs"));
    expect(leavingAsks()).toBe(false);
    expect(save).toHaveBeenCalledOnce();
    await retitle("Next");
    await press("Save");
    expect(savedSurveys()[1]).toEqual(survey("Next"));
  });

  it("is not a conflict when the draft already holds this very survey", async () => {
    // Arrange: the same content with its keys in another order.
    await open();
    await retitle("Mine");
    const { title, pages } = survey("Mine");
    const landed = {
      ...draftOf("4", "Mine"),
      jsonData: JSON.stringify({ pages, title }),
    };
    save.mockResolvedValueOnce({ kind: "conflict", head: landed });

    // Act
    await press("Save");

    // Assert
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(leavingAsks()).toBe(false);
  });

  it("saves on top of its own save whose reply was lost, and still reports someone else's", async () => {
    // Arrange: the first save reaches the draft as version 4, but its reply does not come back.
    await open();
    await retitle("Mine");
    save.mockRejectedValueOnce(new Error("timeout"));
    await press("Save");
    await retitle("Mine, continued");
    save.mockResolvedValueOnce({
      kind: "conflict",
      head: draftOf("4", "Mine"),
    });

    // Act
    await press("Save");

    // Assert
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(save.mock.lastCall![1].version).toBe("4");
    expect(savedSurveys().at(-1)).toEqual(survey("Mine, continued"));
    await retitle("Later");
    conflictOnce();
    await press("Save");
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });
});

it("does not take another editor's matching draft for a save that was refused", async () => {
  // Arrange
  await open();
  await retitle("Mine");
  save.mockResolvedValueOnce({ kind: "failed", message: "Refused." });
  await press("Save");
  await retitle("Mine, continued");
  save.mockResolvedValueOnce({ kind: "conflict", head: draftOf("4", "Mine") });

  // Act
  await press("Save");

  // Assert
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  expect(save).toHaveBeenCalledTimes(2);
});

describe("Publish", () => {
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
      "42",
      expect.objectContaining({ version: "4" }),
      [],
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
      kind: "conflict",
      head: draftOf("9", "Theirs"),
    });

    // Act
    await publish();

    // Assert
    expect(screen.getByRole("alertdialog")).toBeTruthy();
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
      await press("Save");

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

  it("does not call the author's own later save someone else's draft", async () => {
    // Arrange: the author saves version 4 while the start with version 3 is on its way.
    await open();
    let answer!: () => void;
    start.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = () =>
          resolve({ kind: "stale", head: draftOf("4", "Later") });
      }),
    );
    await publish();
    await retitle("Later");
    await act(async () => fireEvent.click(screen.getByText("Save")));

    // Act
    await act(async () => answer());

    // Assert
    await screen.findByText(/^You saved newer changes/);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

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
    expect(save).toHaveBeenCalledExactlyOnceWith(
      "42",
      expect.objectContaining({ version: "9" }),
      opened.jsonData,
    );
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
      await press("Save and check again");
      await screen.findByRole("checkbox");
      expect(savedSurveys()).toEqual([survey("Newer")]);
      expect(start).toHaveBeenCalledTimes(2);
      expect(start.mock.lastCall!.slice(1)).toEqual([{ version: "4" }, []]);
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
    await act(async () => fireEvent.click(screen.getByText("Save")));

    // Assert
    await screen.findByText(/^You saved newer changes after this check\./);
    expect(screen.queryByText(/Your unsaved changes/)).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Publish anyway" })).toBeNull();
    publishEndsWith({ ...refused(finding("a")), draftVersion: "4" });
    await press("Check again");
    await screen.findByRole("checkbox");
    expect(save).toHaveBeenCalledOnce();
    expect(start.mock.lastCall!.slice(1)).toEqual([{ version: "4" }, []]);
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
      expect(save).not.toHaveBeenCalled();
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
        await act(async () => fireEvent.click(screen.getByText("Save")));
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

  it("is disabled and says why without the permission, while Save works", async () => {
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
    await press("Save");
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
    await press("Save");

    // Assert
    expect(save.mock.lastCall![1].version).toBe("3");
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

  it("is saved to the live form by Save, without writing the draft", async () => {
    // Arrange
    theme("9");
    await open();
    await pickTheme();
    expect(leavingAsks()).toBe(true);

    // Act
    await press("Save");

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
    await press("Save");

    // Assert
    expect(screen.queryByText("Saved")).toBeNull();
    expect(leavingAsks()).toBe(true);
  });

  it("does not go live when its own changes could not be saved, but the survey is saved", async () => {
    // Arrange
    theme("9", false);
    await open();
    await pickTheme();
    await retitle("Edited");

    // Act
    await press("Save");

    // Assert
    expect(savedSurveys()).toEqual([survey("Edited")]);
    expect(updateFormThemeAction).not.toHaveBeenCalled();
    expect(screen.queryByText("Saved")).toBeNull();
    expect(leavingAsks()).toBe(true);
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
  ])("shows a new answer as an unsaved change on %s", async (_, onJsonTab) => {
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
    expect(save).not.toHaveBeenCalled();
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
      await press("Save");
      expect(savedSurveys()).toEqual([survey("Answer")]);
    },
  );
});
