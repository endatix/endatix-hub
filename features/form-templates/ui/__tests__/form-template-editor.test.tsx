import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ComponentCollection } from "survey-core";
import { toast } from "@/components/ui/toast";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { initializeCustomQuestions } from "@/lib/questions/infrastructure/specialized-survey-question";
import { updateTemplateJsonAction } from "../../application/update-template-json.action";
import FormTemplateEditor from "../form-template-editor";

const mounted = vi.hoisted(() => ({ creator: undefined as unknown }));
const loadQuestionClasses = vi.hoisted(() => vi.fn());

vi.mock("@/components/ui/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/forms/templates/7",
}));
vi.mock("@/lib/monaco/load-monaco", () => ({
  loadedMonaco: () => undefined,
  loadMonaco: () => Promise.reject(new Error("no Monaco in jsdom")),
  preloadMonaco: () => undefined,
  warmMonaco: () => undefined,
}));
vi.mock("survey-creator-react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("survey-creator-react")>()),
  SurveyCreatorComponent: ({ creator }: { creator: unknown }) => {
    mounted.creator = creator;
    return <p>Canvas</p>;
  },
}));
vi.mock("@/features/forms/ui/editor/survey-creator-custom-questions", () => ({
  loadBuiltInCustomQuestionClasses: loadQuestionClasses,
  customizeQuestionClassesOnCreator: vi.fn(),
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
vi.mock("@/lib/survey-extensions", () => ({
  ALL_EXTENSIONS: [],
  DATA_LISTS_RUNTIME_EXTENSION_ID: "data-lists",
  useSurveyExtensions: () => ({ isReady: true, onCreatorCreated: vi.fn() }),
}));
vi.mock("@/lib/survey-features/form-diagnostics", () => ({
  useTemplateDiagnostics: () => undefined,
}));
vi.mock("@/lib/themes/use-endatix-themes", () => ({
  useEndatixCreatorTheme: () => ({ cssVariables: {}, colorPalette: "light" }),
}));
vi.mock("@/lib/themes/creator-theme", () => ({
  applyEndatixCreatorTheme: vi.fn(),
}));
vi.mock("../../application/update-template-json.action", () => ({
  updateTemplateJsonAction: vi.fn(),
}));
vi.mock("../../application/update-template-name.action", () => ({
  updateTemplateNameAction: vi.fn(),
}));

const text = { type: "text", name: "q" };
const template = (...elements: object[]) => ({
  title: "Template",
  pages: [{ name: "p", elements }],
});
const creator = () => mounted.creator as SurveyCreatorModel;

async function open(json: object) {
  render(
    <FormTemplateEditor templateId="7" templateName="T" templateJson={json} />,
  );
  await screen.findByText("Canvas");
  await waitFor(() =>
    expect(creator().survey.getQuestionByName("q")).toBeTruthy(),
  );
}

async function editAndSave() {
  await act(async () => {
    creator().survey.title = "Edited";
    creator().setModified({ type: "PROPERTY_CHANGED" });
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save Template" }));
  });
}

beforeEach(() => {
  stubResizeObserver();
  mounted.creator = undefined;
  loadQuestionClasses.mockResolvedValue(null);
  vi.mocked(updateTemplateJsonAction).mockResolvedValue({
    kind: "success",
    value: undefined,
  } as never);
});

describe("a template when custom questions cannot be loaded", () => {
  it("opens for editing, and says so", async () => {
    // Act
    await open(template(text));
    await editAndSave();

    // Assert
    expect(
      screen.getByText("Custom questions could not be loaded"),
    ).toBeTruthy();
    expect(updateTemplateJsonAction).toHaveBeenCalledOnce();
  });

  it("opens to look at only when it uses one, and saves nothing", async () => {
    // Act
    await open(template(text, { type: "star-rating-grid", name: "stars" }));
    await editAndSave();

    // Assert
    expect(screen.getByText(/star-rating-grid/)).toBeTruthy();
    expect(creator().readOnly).toBe(true);
    expect(updateTemplateJsonAction).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining("star-rating-grid"),
    );
  });

  it("keeps the question when Try again is pressed on the JSON tab", async () => {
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
    await open(template(text, { type: "star-rating-grid", name: "stars" }));
    await act(async () => {
      creator().activeTab = "json";
    });

    // Act
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });

    // Assert
    expect(creator().activeTab).toBe("designer");
    expect(creator().survey.getQuestionByName("stars")).toBeTruthy();
    expect(creator().readOnly).toBe(false);
    ComponentCollection.Instance.remove("star-rating-grid");
  });
});
