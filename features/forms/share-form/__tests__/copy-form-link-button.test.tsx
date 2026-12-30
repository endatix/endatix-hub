import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CopyFormLinkButton } from "../ui/copy-form-link-button";

const mocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  writeText: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock("@/components/ui/toast", () => ({
  toast: {
    success: mocks.success,
    error: mocks.error,
    dismiss: mocks.dismiss,
  },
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
            "Select the link in the form's Share panel and copy it by hand.",
        }),
      ),
    );
    expect(mocks.success).not.toHaveBeenCalled();
  });

  const reading = () => {
    let answer: (access: typeof PRIVATE) => void = () => {};
    const read = () =>
      new Promise<typeof PRIVATE>((resolve) => (answer = resolve));
    return { read, answer: (access: typeof PRIVATE) => answer(access) };
  };

  it("says it copied at once, then replaces that toast with who can open the form", async () => {
    // Arrange
    mocks.writeText.mockResolvedValue(undefined);
    mocks.success.mockReturnValueOnce("first");
    const { read, answer } = reading();
    render(<CopyFormLinkButton formId="7" access={read} />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(mocks.success).toHaveBeenCalledOnce());
    answer(PRIVATE);

    // Assert
    await waitFor(() => expect(mocks.success).toHaveBeenCalledTimes(2));
    expect(mocks.success.mock.calls.map(([toast]) => toast.title)).toEqual([
      "Link copied",
      "Link copied. Only people in your organization can open it",
    ]);
    // A toast of its own, so it gets a full countdown.
    expect(mocks.dismiss).toHaveBeenCalledExactlyOnceWith("first");
    expect(mocks.success.mock.lastCall?.[0]).not.toHaveProperty("id");
  });

  it("keeps the first toast when there is nothing to add", async () => {
    // Arrange
    mocks.writeText.mockResolvedValue(undefined);
    const read = vi.fn(() => Promise.resolve({ ...PRIVATE, isPublic: true }));
    render(<CopyFormLinkButton formId="7" access={read} />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(read).toHaveBeenCalled());
    await act(() => Promise.resolve());

    // Assert
    expect(mocks.success).toHaveBeenCalledOnce();
    expect(mocks.dismiss).not.toHaveBeenCalled();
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
