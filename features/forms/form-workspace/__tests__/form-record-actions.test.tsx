import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FormRecordActions } from "../ui/form-record-actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/forms/ui/delete-form-confirm", () => ({
  DeleteFormConfirm: () => null,
}));
vi.mock("@/features/forms/ui/save-as-template-dialog", () => ({
  SaveAsTemplateDialog: () => null,
}));

describe("FormRecordActions", () => {
  it("keeps the copy-link icon right after Share, at every width", () => {
    // Arrange
    const actions = <FormRecordActions formId="7" share={{ access: null }} />;

    // Act
    render(actions);

    // Assert
    const copy = screen.getByRole("button", { name: "Copy link" });
    expect(copy.previousElementSibling?.textContent).toBe("Share");
    expect(copy.className).not.toContain("hidden");
  });

  it("previews the form from the button beside Share, and records its versions", async () => {
    // Arrange
    render(
      <FormRecordActions
        formId="7"
        share={{ access: null }}
        form={{
          id: "7",
          name: "Intake",
          submissionsCount: 0,
          preview: {
            neverPublished: true,
            waitingEdits: false,
            isEnabled: true,
          },
        }}
      />,
    );

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));

    // Assert
    const dialog = await screen.findByRole("dialog", { name: "Preview" });
    expect(dialog.querySelector("iframe")?.getAttribute("src")).toBe(
      "/share/7/preview?version=draft",
    );
  });

  it("offers no preview of a form that failed to load", () => {
    // Act
    render(<FormRecordActions formId="7" share={{ access: null }} />);

    // Assert
    const preview = screen.getByRole("button", { name: "Preview" });
    expect((preview as HTMLButtonElement).disabled).toBe(true);
  });

  it("gives the keyboard back to More options when Preview was opened from the menu", async () => {
    // Arrange
    render(
      <FormRecordActions
        formId="7"
        share={{ access: null }}
        form={{
          id: "7",
          name: "Intake",
          submissionsCount: 0,
          preview: {
            neverPublished: true,
            waitingEdits: false,
            isEnabled: true,
          },
        }}
      />,
    );
    const more = screen.getByRole("button", { name: "More options" });
    fireEvent.keyDown(more, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Preview" }));
    const dialog = await screen.findByRole("dialog", { name: "Preview" });

    // Act
    fireEvent.keyDown(dialog, { key: "Escape" });

    // Assert
    await waitFor(() => expect(document.activeElement).toBe(more));
  });

  it("gives the keyboard back to More options when Share was opened from the menu", async () => {
    // Arrange
    render(<FormRecordActions formId="7" share={{ access: null }} />);
    const more = screen.getByRole("button", { name: "More options" });
    fireEvent.keyDown(more, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Share" }));
    const dialog = await screen.findByRole("dialog", { name: "Share form" });

    // Act
    fireEvent.keyDown(dialog, { key: "Escape" });

    // Assert
    await waitFor(() => expect(document.activeElement).toBe(more));
  });
});
