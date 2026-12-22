import { act, fireEvent, screen } from "@testing-library/react";
import { startTransition, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import ChatBox from "@/features/forms/ui/chat/chat-box";
import { renderWithBrand } from "@/test/render-with-brand";

const sendPrompt = vi.hoisted(() => vi.fn());
vi.mock("@/features/forms/use-cases/design-form", () => ({
  useFormAssistant: () => ({ chatContext: undefined, sendPrompt }),
}));

/** Navigates the way the router does: in a transition. */
function Page() {
  const [page, setPage] = useState("Designer");
  return (
    <>
      <p>{page}</p>
      <button onClick={() => startTransition(() => setPage("Overview"))}>
        Go
      </button>
      <ChatBox />
    </>
  );
}

describe("ChatBox", () => {
  it("does not hold a navigation while the assistant answers", async () => {
    // Arrange
    sendPrompt.mockReturnValue(new Promise(() => {}));
    renderWithBrand(<Page />);
    const prompt = screen.getByLabelText("Your prompt here");
    fireEvent.change(prompt, { target: { value: "Add a page" } });
    await act(async () => {
      fireEvent.keyDown(prompt, { key: "Enter" });
    });
    expect(sendPrompt).toHaveBeenCalledOnce();

    // Act
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Go" }));
    });

    // Assert
    screen.getByText("Overview");
  });
});
