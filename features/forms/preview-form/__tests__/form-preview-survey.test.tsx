import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalizedModel } from "@/lib/localization/create-localized-model";
import { FormPreviewSurvey } from "../ui/form-preview-survey";

vi.mock("@/features/asset-storage/client", () => ({
  RichTextImageDisplay: ({ children }: { children: React.ReactNode }) =>
    children,
  useRespondentImagePass: () => undefined,
  useStorageReadRuntime: () => () => null,
  useStorageView: () => ({
    setModelMetadata: vi.fn(),
    prefetchPrivateReadUrlsForModel: vi.fn(),
  }),
}));

vi.mock("@/lib/survey-extensions/ui/use-survey-extensions", () => {
  const extensions = { isReady: true, onModelCreated: () => undefined };
  return { useSurveyExtensions: () => extensions };
});

const languageSelector = vi.fn((_: { remember?: boolean }) => null);

vi.mock("@/features/public-form", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/public-form")>()),
  LanguageSelector: (props: { remember?: boolean }) => languageSelector(props),
}));

vi.mock("@/features/data-lists/designer-choices", () => ({
  designerDataListChoiceSource: {},
}));

vi.mock("@/lib/localization/create-localized-model", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/lib/localization/create-localized-model")
    >();
  return { createLocalizedModel: vi.fn(actual.createLocalizedModel) };
});

const request = vi.fn();

beforeEach(() => {
  request.mockReset();
  vi.stubGlobal("fetch", request);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const definition = {
  elements: [{ type: "text", name: "name", title: "Your name" }],
};

describe("FormPreviewSurvey", () => {
  it(
    "can be filled in without a response being sent",
    { timeout: 30_000 },
    async () => {
      // Arrange
      render(
        <FormPreviewSurvey
          formId="7"
          definition={definition}
          customQuestions={[]}
        />,
      );
      const name = await screen.findByRole(
        "textbox",
        { name: "Your name" },
        { timeout: 15_000 },
      );

      // Act
      fireEvent.change(name, { target: { value: "done" } });
      fireEvent.click(screen.getByRole("button", { name: "Complete" }));

      // Assert
      await waitFor(() =>
        expect(screen.getByText(/Nothing was submitted/)).toBeTruthy(),
      );
      expect(screen.getByDisplayValue("done")).toBeTruthy();
      expect(request).not.toHaveBeenCalled();
      // A language picked here is not kept for the next real visit.
      expect(languageSelector).toHaveBeenLastCalledWith(
        expect.objectContaining({ remember: false }),
      );
    },
  );

  it("keeps a chosen file in the browser", { timeout: 30_000 }, async () => {
    // Arrange
    render(
      <FormPreviewSurvey
        formId="7"
        definition={{
          elements: [{ type: "file", name: "receipt", storeDataAsText: false }],
        }}
        customQuestions={[]}
      />,
    );
    await screen.findByRole(
      "button",
      { name: "Complete" },
      { timeout: 15_000 },
    );

    // Act
    // SurveyJS listens for the file only once its button is used.
    fireEvent.click(document.querySelector(".sd-file__choose-btn")!);
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [new File(["paid"], "receipt.txt")] },
    });

    // Assert
    expect(await screen.findAllByText("receipt.txt")).not.toHaveLength(0);
    expect(request).not.toHaveBeenCalled();
  });

  it("says so when the form cannot be built", { timeout: 30_000 }, async () => {
    // Arrange
    vi.mocked(createLocalizedModel).mockRejectedValueOnce(new Error("broken"));

    // Act
    render(
      <FormPreviewSurvey
        formId="7"
        definition={definition}
        theme="not a theme"
        customQuestions={[]}
      />,
    );

    // Assert
    expect(
      await screen.findByRole("alert", {}, { timeout: 15_000 }),
    ).toHaveProperty(
      "textContent",
      "The preview could not load. Close it and try again.",
    );
  });
});
