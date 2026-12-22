import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CopyFormLinkButton } from "../ui/copy-form-link-button";

const mocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  writeText: vi.fn(),
}));

vi.mock("@/components/ui/toast", () => ({
  toast: { success: mocks.success, error: mocks.error },
}));

const PRIVATE = { isPublic: false, isEnabled: true };

describe("CopyFormLinkButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("navigator", {
      ...navigator,
      clipboard: { writeText: mocks.writeText },
    });
  });

  it("copies the share link and says who can open it", async () => {
    // Arrange
    mocks.writeText.mockResolvedValue(undefined);
    render(<CopyFormLinkButton formId="7" access={PRIVATE} />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

    // Assert
    await waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Link copied. Only people who sign in can open it",
        }),
      ),
    );
    expect(mocks.writeText).toHaveBeenCalledWith(
      `${globalThis.location.origin}/share/7`,
    );
  });

  it("says so when the browser refuses to copy", async () => {
    // Arrange
    mocks.writeText.mockRejectedValue(new Error("denied"));
    render(<CopyFormLinkButton formId="7" access={PRIVATE} />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

    // Assert
    await waitFor(() =>
      expect(mocks.error).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Couldn't copy the link" }),
      ),
    );
    expect(mocks.success).not.toHaveBeenCalled();
  });
});
