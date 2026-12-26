import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createNextNavigationMock } from "@/__tests__/utils/mock-next";
import { toast } from "@/components/ui/toast";
import { Result } from "@/lib/result";
import {
  createBlankFormAction,
  createFormFromStarterAction,
} from "../create-starter-form.action";
import { FirstFormScreen } from "../ui/first-form-screen";

const push = vi.fn();
vi.mock("next/navigation", () =>
  createNextNavigationMock({ useRouter: vi.fn(() => ({ push })) }),
);
vi.mock("@/components/ui/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("../create-starter-form.action", () => ({
  createFormFromStarterAction: vi.fn(),
  createBlankFormAction: vi.fn(),
}));

const card = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name: new RegExp(name) });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(createFormFromStarterAction).mockResolvedValue(
    Result.success("42"),
  );
  vi.mocked(createBlankFormAction).mockResolvedValue(Result.success("43"));
});

describe("FirstFormScreen", () => {
  it.each([
    ["Acme", "Create the first form for Acme"],
    [undefined, "Create your first form"],
  ])("for the organization %s it says %j", (organizationName, heading) => {
    // Act
    render(<FirstFormScreen organizationName={organizationName} />);

    // Assert
    expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
  });

  it("offers the four starters, then a blank form", () => {
    // Act
    render(<FirstFormScreen />);

    // Assert
    const texts = screen.getAllByRole("button").map((b) => b.textContent);
    expect(texts).toEqual([
      expect.stringContaining("Customer feedback"),
      expect.stringContaining("Event registration"),
      expect.stringContaining("Contact request"),
      expect.stringContaining("Employee survey"),
      expect.stringContaining("Blank form"),
    ]);
  });

  it("opens the designer once, even when a second card is clicked", async () => {
    // Arrange
    render(<FirstFormScreen />);

    // Act
    fireEvent.click(card("Event registration"));
    fireEvent.click(card("Creating"));
    fireEvent.click(card("Blank form"));

    // Assert
    await waitFor(() => expect(push).toHaveBeenCalledWith("/forms/42/design"));
    expect(createFormFromStarterAction).toHaveBeenCalledExactlyOnceWith({
      starterId: "event-registration",
    });
    expect(createBlankFormAction).not.toHaveBeenCalled();
    expect(card("Blank form").getAttribute("aria-disabled")).toBe("true");
  });

  it("opens a blank form in the designer", async () => {
    // Arrange
    render(<FirstFormScreen />);

    // Act
    fireEvent.click(card("Blank form"));

    // Assert
    await waitFor(() => expect(push).toHaveBeenCalledWith("/forms/43/design"));
  });

  it.each([
    ["refused", () => Promise.resolve(Result.error<string>("No more forms."))],
    ["lost", () => Promise.reject(new Error("offline"))],
  ])("can be tried again after a %s request", async (_, answer) => {
    // Arrange
    vi.mocked(createFormFromStarterAction).mockImplementation(answer);
    render(<FirstFormScreen />);

    // Act
    fireEvent.click(card("Contact request"));

    // Assert
    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(card("Contact request").getAttribute("aria-disabled")).toBe(
        "false",
      ),
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("stays on the page the person went to meanwhile", async () => {
    // Arrange
    window.history.replaceState(null, "", "/forms");
    let answer: (result: Result<string>) => void = () => {};
    vi.mocked(createFormFromStarterAction).mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    render(<FirstFormScreen />);
    fireEvent.click(card("Contact request"));

    // Act
    window.history.replaceState(null, "", "/settings");
    answer(Result.success("42"));

    // Assert
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
    expect(push).not.toHaveBeenCalled();
  });
});
