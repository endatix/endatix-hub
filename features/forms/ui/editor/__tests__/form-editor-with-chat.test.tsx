import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import FormEditorWithChat from "../form-editor-with-chat";

vi.mock("../form-editor-container", () => ({ default: () => <p>Canvas</p> }));
vi.mock("../../chat/chat-box", () => ({ default: () => null }));
vi.mock("../../chat/chat-thread", () => ({ default: () => null }));
vi.mock(
  "@/features/forms/use-cases/design-form/ui/assistant-folder-select",
  () => ({ AssistantFolderSelect: () => null }),
);
vi.mock("../../../use-cases/design-form/form-assistant.context", () => ({
  useFormAssistant: () => ({ chatContext: undefined }),
}));

const DESIGNER_WIDTH = 1500;
let assistantWidth: number;
let reportSizes: Set<ResizeObserverCallback>;

const assistantPanel = () =>
  screen.getByText("AI Assistant").closest<HTMLElement>("[data-panel]")!;

/** The assistant panel's part of the designer's width, in percent. */
const assistantPercentage = () => 100 * Number(assistantPanel().style.flexGrow);

/** Lays the assistant panel out at a width, as the browser reports it. */
async function layOut(width: number) {
  assistantWidth = Math.round(width);
  const entry = {
    target: assistantPanel(),
    borderBoxSize: [{ inlineSize: width, blockSize: 900 }],
  } as unknown as ResizeObserverEntry;
  await act(async () =>
    reportSizes.forEach((report) => report([entry], {} as ResizeObserver)),
  );
}

async function renderDesigner() {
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
  // The panel collapses itself when it first gets more than 300 pixels.
  await layOut(450);
}

describe("the assistant panel", () => {
  beforeEach(() => {
    // jsdom has no layout: the test says how wide the panels are, and when that changes.
    assistantWidth = 450;
    reportSizes = new Set();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly report: ResizeObserverCallback) {}
        observe() {
          reportSizes.add(this.report);
        }
        unobserve() {}
        disconnect() {
          reportSizes.delete(this.report);
        }
      },
    );
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
      function (this: HTMLElement) {
        if (!this.hasAttribute("data-panel")) return DESIGNER_WIDTH;
        return this.textContent === "Canvas"
          ? DESIGNER_WIDTH - assistantWidth
          : assistantWidth;
      },
    );
  });

  it("keeps 4 percent of the width when it is collapsed", async () => {
    // Act
    await renderDesigner();

    // Assert
    expect(assistantPercentage()).toBeCloseTo(4);
  });

  it("opens from its strip when the browser rounds the strip up", async () => {
    // Arrange
    await renderDesigner();
    await layOut(DESIGNER_WIDTH * 0.04001);

    // Act
    fireEvent.click(screen.getByRole("button"));
    await layOut(450);

    // Assert
    expect(assistantPercentage()).toBeCloseTo(30, 0);
  });
});
