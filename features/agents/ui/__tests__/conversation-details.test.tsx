import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Conversation,
  Message,
  MessageRole,
} from "@/lib/endatix-api/types";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import ConversationDetails from "../conversation-details";

vi.mock("@/features/forms/ui/preview/preview-form-container", () => ({
  default: () => null,
}));

const message = (
  sequence: number,
  role: MessageRole,
  content: string,
): Message => ({
  id: `${sequence}`,
  conversationId: "2",
  role,
  content,
  tokenUsage: null,
  metadataJson: null,
  createdAt: new Date("2026-01-01T10:00:00Z"),
  sequence,
  isDeleted: false,
});

const conversation: Conversation = {
  id: "2",
  agentId: "1",
  userId: "3",
  resultJson: null,
  title: null,
  result: null,
  createdAt: "2026-01-01T10:00:00Z",
  modifiedAt: "2026-01-01T10:00:00Z",
  messageCount: 3,
  messages: [
    message(2, "assistant", "Here is a visit form."),
    message(1, "user", "Create a visit form"),
    message(0, "system", "You design forms."),
  ],
};

describe("ConversationDetails", () => {
  beforeEach(() => stubResizeObserver());

  it("shows what the person and the agent wrote, in order, outside the designer", () => {
    // Act
    render(<ConversationDetails conversation={conversation} />);

    // Assert
    const written = screen.getAllByText(/visit form/).map((p) => p.textContent);
    expect(written).toEqual(["Create a visit form", "Here is a visit form."]);
    expect(screen.queryByText("You design forms.")).toBeNull();
  });
});
