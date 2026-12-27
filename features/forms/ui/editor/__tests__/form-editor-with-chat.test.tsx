import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import FormEditorWithChat from "../form-editor-with-chat";

vi.mock("../form-editor-container", () => ({ default: () => <p>Canvas</p> }));
vi.mock("../../chat/chat-box", () => ({ default: () => null }));
vi.mock("../../chat/chat-thread", () => ({ default: () => null }));
vi.mock(
  "@/features/forms/use-cases/design-form/ui/assistant-folder-select",
  () => ({
    AssistantFolderSelect: () => null,
  }),
);
vi.mock("../../../use-cases/design-form/form-assistant.context", () => ({
  useFormAssistant: () => ({ chatContext: undefined }),
}));

/** The assistant panel's part of the designer's width, in percent. */
const assistantPercentage = () =>
  100 *
  Number(
    screen.getByText("AI Assistant").closest<HTMLElement>("[data-panel]")?.style
      .flexGrow,
  );

describe("the assistant panel", () => {
  beforeEach(() => {
    stubResizeObserver();
    // jsdom has no layout, and the panels need a width to turn their sizes into percentages.
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(1500);
  });

  it("keeps 4 percent of the width when it is collapsed, so its open button stays in view", async () => {
    // Arrange
    vi.stubGlobal("innerWidth", 500);

    // Act
    await act(async () =>
      render(
        <FormEditorWithChat
          formId="1"
          loaded={{} as never}
          formName="Visit"
          onSaveDraft={vi.fn()}
          onAssistantAnswer={vi.fn()}
          readDefinition={() => Result.success("{}")}
        />,
      ),
    );

    // Assert
    expect(assistantPercentage()).toBeCloseTo(4);
  });
});
