import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ShareDialog } from "../ui/share-dialog";

const SHARE = {
  access: { isPublic: false, isEnabled: true },
  settingsHref: "/forms/123/settings" as const,
};

function ShareButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Share</button>
      <ShareDialog
        formId="123"
        share={SHARE}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

describe("ShareDialog", () => {
  it("gives the keyboard back to the button that opened it", async () => {
    // Arrange
    render(<ShareButton />);
    const opener = screen.getByRole("button", { name: "Share" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog");

    // Act
    fireEvent.keyDown(dialog, { key: "Escape" });

    // Assert
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("opens with the keyboard on Copy link", async () => {
    // Arrange
    const dialog = (
      <ShareDialog formId="123" share={SHARE} open onOpenChange={() => {}} />
    );

    // Act
    render(dialog);

    // Assert
    const copy = screen.getByRole("button", { name: "Copy link" });
    await waitFor(() => expect(document.activeElement).toBe(copy));
  });

  it("closes when the link to the settings is followed", () => {
    // Arrange
    const onOpenChange = vi.fn();
    render(
      <ShareDialog
        formId="123"
        share={SHARE}
        open
        onOpenChange={onOpenChange}
      />,
    );
    const link = screen.getByRole("link", { name: "Change who can open it" });
    link.addEventListener("click", (event) => event.preventDefault());

    // Act
    fireEvent.click(link);

    // Assert
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
