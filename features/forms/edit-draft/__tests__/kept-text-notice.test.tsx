import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import type { KeptText } from "@/lib/survey-features/draft-autosave/text-copies";
import { KeptTextNotice } from "../kept-text-notice";
import type { TextKeeper } from "../text-keeper";

vi.mock("@/components/ui/toast", () => ({ toast: { error: vi.fn() } }));

const broken: KeptText = {
  id: "a",
  text: "{",
  reason: "error",
  at: Date.now(),
};
const openText = vi.fn<(text: string, dropped: () => void) => boolean>();

function setup(
  left: KeptText[] = [broken],
  { isMoved = false, isTaken = false } = {},
) {
  let offered = left;
  let isShowing = false;
  const listeners = new Set<() => void>();
  const drop = (kept: KeptText) => {
    offered = offered.filter((one) => one !== kept);
    listeners.forEach((listener) => listener());
  };
  const keeper = {
    offered: () => offered,
    offer: () => (isShowing ? undefined : offered[0]),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    isMoved: vi.fn(async () => isMoved),
    open: vi.fn<TextKeeper["open"]>(async (kept, show) => {
      if (isTaken) drop(kept as KeptText);
      if (isTaken || !show?.(kept.text, () => true)) return false;
      isShowing = true;
      drop(kept as KeptText);
      return true;
    }),
    discard: vi.fn(drop),
  };
  render(
    <KeptTextNotice
      keeper={keeper as unknown as TextKeeper}
      openText={openText}
    />,
  );
  return keeper;
}

const click = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

beforeEach(() => {
  openText.mockReturnValue(true);
});

describe("KeptTextNotice", () => {
  it("says that the JSON with an error was not saved, and opens nothing by itself", () => {
    // Arrange & Act
    setup();

    // Assert
    expect(screen.getByRole("status").textContent).toMatch(
      /^Your JSON from .+ has an error and was not saved\.$/,
    );
    expect(openText).not.toHaveBeenCalled();
  });

  it("names a number that is too long", () => {
    // Arrange & Act
    setup([{ ...broken, reason: "number" }]);

    // Assert
    expect(screen.getByRole("status").textContent).toContain(
      "has a number that is too long and was not saved.",
    );
  });

  it("says that the draft changed meanwhile", async () => {
    // Arrange & Act
    setup([broken], { isMoved: true });

    // Assert
    expect(
      await screen.findByText(/The draft changed since then/),
    ).toBeDefined();
  });

  it("opens the text in the JSON tab and is gone, older texts included", async () => {
    // Arrange
    setup([broken, { ...broken, id: "b" }]);

    // Act
    await click("Open it");

    // Assert
    expect(openText).toHaveBeenCalledWith("{", expect.any(Function));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("stays when the JSON tab holds other unsaved text", async () => {
    // Arrange
    openText.mockReturnValue(false);
    setup();

    // Act
    await click("Open it");

    // Assert
    expect(toast.error).toHaveBeenCalledWith(
      "The JSON tab could not show it. Save or undo what is there first.",
    );
    expect(screen.getByRole("status")).toBeDefined();
  });

  it("goes away when another tab has the text", async () => {
    // Arrange
    setup([broken], { isTaken: true });

    // Act
    await click("Open it");

    // Assert
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("discards the text and offers the one before it", async () => {
    // Arrange
    const keeper = setup([broken, { ...broken, id: "b", reason: "number" }]);

    // Act
    await click("Discard it");

    // Assert
    expect(keeper.discard).toHaveBeenCalledWith(broken);
    expect(screen.getByRole("status").textContent).toContain("too long");
  });

  it("can be tried again after the device could not be read", async () => {
    // Arrange
    const keeper = setup();
    keeper.open.mockRejectedValueOnce(new Error("read failed"));

    // Act
    await click("Open it");

    // Assert
    expect(toast.error).toHaveBeenCalledWith(
      "Your unsaved JSON could not be read from this device. Try again.",
    );
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Open it" })
        .disabled,
    ).toBe(false);
  });
});
