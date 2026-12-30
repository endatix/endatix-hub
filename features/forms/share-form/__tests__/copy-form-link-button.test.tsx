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
          title: "Link copied. Only people in your organization can open it",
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
        expect.objectContaining({
          title: "Couldn't copy the link",
          description:
            "Open Share on the form's page, then select the link and copy it by hand.",
        }),
      ),
    );
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it("says it copied at once, and adds who can open the form to the same toast", async () => {
    // Arrange
    mocks.writeText.mockResolvedValue(undefined);
    let answer: (access: typeof PRIVATE) => void = () => {};
    const read = () =>
      new Promise<typeof PRIVATE>((resolve) => (answer = resolve));
    render(<CopyFormLinkButton formId="7" access={read} />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    const wasCopiedAtOnce = mocks.writeText.mock.calls.length;
    await waitFor(() => expect(mocks.success).toHaveBeenCalledOnce());
    answer(PRIVATE);

    // Assert
    expect(wasCopiedAtOnce).toBe(1);
    await waitFor(() => expect(mocks.success).toHaveBeenCalledTimes(2));
    const [first, second] = mocks.success.mock.calls.map(([toast]) => toast);
    expect(first.title).toBe("Link copied");
    expect(second.title).toBe(
      "Link copied. Only people in your organization can open it",
    );
    expect(second.id).toBe(first.id);
  });

  it("does not read who can open the form when nothing was copied", async () => {
    // Arrange
    mocks.writeText.mockRejectedValue(new Error("denied"));
    const read = vi.fn(() => Promise.resolve(PRIVATE));
    render(<CopyFormLinkButton formId="7" access={read} />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

    // Assert
    await waitFor(() => expect(mocks.error).toHaveBeenCalled());
    expect(read).not.toHaveBeenCalled();
  });
});
