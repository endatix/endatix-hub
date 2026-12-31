import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

vi.mock("@/features/data-lists/designer-choices", () => ({
  designerDataListChoiceSource: {},
}));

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
  triggers: [{ type: "complete", expression: "{name} = 'done'" }],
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
      fireEvent.keyDown(name, { key: "Enter" });

      // Assert
      await waitFor(() =>
        expect(screen.getByDisplayValue("done")).toBeTruthy(),
      );
      expect(screen.queryByRole("button", { name: "Complete" })).toBeNull();
      expect(request).not.toHaveBeenCalled();
    },
  );
});
