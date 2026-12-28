import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import { Result, type ResultType } from "@/lib/result";
import { setFormOpenAction } from "../../set-form-open.action";
import { CloseOrOpenForm } from "../close-or-open-form";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/ui/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("../../set-form-open.action", () => ({ setFormOpenAction: vi.fn() }));

const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });

function askToClose() {
  render(<CloseOrOpenForm form={{ id: "7", isEnabled: true }} />);
  fireEvent.click(button("Close form"));
}

describe("CloseOrOpenForm", () => {
  beforeEach(() => {
    vi.mocked(setFormOpenAction).mockResolvedValue(Result.success(undefined));
    refresh.mockReset();
  });

  it("closes an open form only after the question", async () => {
    // Arrange
    askToClose();
    expect(setFormOpenAction).not.toHaveBeenCalled();

    // Act
    fireEvent.click(button("Close form"));

    // Assert
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("The form is closed"),
    );
    expect(setFormOpenAction).toHaveBeenCalledExactlyOnceWith("7", false);
    expect(refresh).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("changes nothing on Cancel", () => {
    // Arrange
    askToClose();

    // Act
    fireEvent.click(button("Cancel"));

    // Assert
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(setFormOpenAction).not.toHaveBeenCalled();
  });

  it("opens a closed form at once", async () => {
    // Arrange
    render(<CloseOrOpenForm form={{ id: "7", isEnabled: false }} />);

    // Act
    fireEvent.click(button("Open form"));

    // Assert
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("The form is open"),
    );
    expect(setFormOpenAction).toHaveBeenCalledExactlyOnceWith("7", true);
  });

  it("says why it failed and keeps the question", async () => {
    // Arrange
    vi.mocked(setFormOpenAction).mockResolvedValue(Result.error("Try later."));
    askToClose();

    // Act
    fireEvent.click(button("Close form"));

    // Assert
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Try later."));
    expect(screen.getByRole("alertdialog")).toBeDefined();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("stays on the page when no answer comes back", async () => {
    // Arrange
    vi.mocked(setFormOpenAction).mockRejectedValue(
      new Error("Failed to fetch"),
    );
    askToClose();

    // Act
    fireEvent.click(button("Close form"));

    // Assert
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "No answer came back. Reload the page to see whether the form is open.",
      ),
    );
    expect(screen.getByRole("alertdialog")).toBeDefined();
  });

  it("cannot be sent twice or cancelled while it runs", async () => {
    // Arrange
    let answer: (result: ResultType<void>) => void = () => {};
    vi.mocked(setFormOpenAction).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    askToClose();

    // Act
    fireEvent.click(button("Close form"));

    // Assert
    await waitFor(() => expect(button("Close form").disabled).toBe(true));
    expect(button("Cancel").disabled).toBe(true);
    answer(Result.success(undefined));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("can't be opened twice while it runs, and keeps the keyboard focus", async () => {
    // Arrange
    let answer: (result: ResultType<void>) => void = () => {};
    vi.mocked(setFormOpenAction).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const form = { id: "7", isEnabled: false };
    const { rerender } = render(<CloseOrOpenForm form={form} />);
    refresh.mockImplementation(() =>
      rerender(<CloseOrOpenForm form={{ ...form, isEnabled: true }} />),
    );
    button("Open form").focus();

    // Act
    fireEvent.click(button("Open form"));

    // Assert
    await waitFor(() => expect(button("Open form").disabled).toBe(true));
    // A browser drops the focus of a button that gets disabled; jsdom does not.
    button("Open form").blur();
    answer(Result.success(undefined));
    await waitFor(() => expect(button("Close form").disabled).toBe(false));
    expect(document.activeElement).toBe(button("Close form"));
  });

  it("gives the keyboard focus back after the question", async () => {
    // Arrange
    askToClose();

    // Act
    fireEvent.click(button("Cancel"));

    // Assert
    await waitFor(() =>
      expect(document.activeElement).toBe(button("Close form")),
    );
  });
});
