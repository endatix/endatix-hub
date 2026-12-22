import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ShareDialog } from "../share-dialog";

const SHARE = {
  access: { isPublic: false, isEnabled: true },
  settingsHref: "/forms/123/settings" as const,
};

describe("ShareDialog", () => {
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
