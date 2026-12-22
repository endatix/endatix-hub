import { act, render, screen } from "@testing-library/react";
import type { PanelProps } from "react-resizable-panels";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import FormEditorWithChat from "../form-editor-with-chat";

const panels = vi.hoisted(() => ({
  chat: undefined as PanelProps | undefined,
  isCollapsed: false,
  collapse: vi.fn(),
}));

// jsdom has no layout, so the test plays the library: it reports the sizes.
vi.mock("@/components/ui/resizable", () => ({
  ResizableHandle: () => null,
  ResizablePanelGroup: ({ children }: React.PropsWithChildren) => children,
  ResizablePanel: (props: PanelProps) => {
    if (props.panelRef && "current" in props.panelRef) {
      panels.chat = props;
      props.panelRef.current = {
        collapse: panels.collapse,
        isCollapsed: () => panels.isCollapsed,
      } as never;
    }
    return props.children;
  },
}));
vi.mock("../form-editor-container", () => ({ default: () => null }));
vi.mock("../../chat/chat-box", () => ({ default: () => <p>Prompt</p> }));
vi.mock("../../chat/chat-thread", () => ({ default: () => null }));
vi.mock(
  "@/features/forms/use-cases/design-form/ui/assistant-folder-select",
  () => ({ AssistantFolderSelect: () => null }),
);
vi.mock(
  "@/features/forms/use-cases/design-form/form-assistant.context",
  () => ({ useFormAssistant: () => ({ chatContext: {} }) }),
);

const resizeTo = (asPercentage: number, isCollapsed: boolean) =>
  act(async () => {
    panels.isCollapsed = isCollapsed;
    const size = { asPercentage, inPixels: asPercentage * 16 };
    panels.chat?.onResize?.(size, "chat", undefined);
  });

beforeEach(() => {
  panels.isCollapsed = false;
  render(
    <FormEditorWithChat
      formId="42"
      formName="Survey"
      loaded={{ json: {} }}
      onSaveDraft={async () => true}
      onAssistantAnswer={vi.fn()}
      readDefinition={() => Result.success("{}")}
    />,
  );
});

describe("the assistant panel", () => {
  it("is sized in percentages, not pixels", () => {
    // Assert
    expect(panels.chat).toMatchObject({
      defaultSize: "30%",
      minSize: "30%",
      collapsedSize: "4%",
    });
  });

  it("stays open at its opening width, and shows the prompt again after a collapse", async () => {
    // Act & Assert
    await resizeTo(30, false);
    expect(panels.collapse).not.toHaveBeenCalled();
    expect(screen.getByText("Prompt")).toBeTruthy();
    await resizeTo(4, true);
    expect(screen.queryByText("Prompt")).toBeNull();
    await resizeTo(30, false);
    expect(screen.getByText("Prompt")).toBeTruthy();
  });
});
