import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FullRecompileConfirm,
  useFullRecompileConfirm,
} from "../ui/full-recompile-confirm";

function Harness(dialog: {
  busy: boolean;
  fullRecompile: boolean;
  handlePrepare: () => Promise<void>;
}) {
  const recompile = useFullRecompileConfirm(dialog);
  return (
    <>
      <button
        type="button"
        ref={recompile.confirm.returnFocusRef}
        onClick={recompile.request}
      >
        Prepare
      </button>
      <FullRecompileConfirm {...recompile.confirm} />
    </>
  );
}

function renderHarness(fullRecompile: boolean, busy = false) {
  const handlePrepare = vi.fn().mockResolvedValue(undefined);
  render(
    <Harness
      busy={busy}
      fullRecompile={fullRecompile}
      handlePrepare={handlePrepare}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Prepare" }));
  return handlePrepare;
}

/** Gives closing dialogs an exit animation, so the button stays clickable while it plays. */
function keepClosingDialogsMounted() {
  const original = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
    const animationName = () =>
      element.getAttribute("data-state") === "closed" ? "exit" : "enter";
    return new Proxy(original(element), {
      get(target, key) {
        if (key === "animationName") return animationName();
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  });
}

describe("FullRecompileConfirm", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    [
      "Cancel",
      () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })),
    ],
    [
      "Escape",
      () =>
        fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" }),
    ],
  ])(
    "returns focus to Prepare when the confirmation closes by %s",
    async (_, close) => {
      // Arrange
      renderHarness(true);
      await screen.findByRole("alertdialog");

      // Act
      close();

      // Assert
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Prepare" }),
      );
    },
  );

  it("prepares at once when Full recompile is not ticked", () => {
    expect(renderHarness(false)).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("explains what a full recompile changes before it starts", async () => {
    // Act
    const handlePrepare = renderHarness(true);

    // Assert
    const text = (await screen.findByRole("alertdialog")).textContent;
    expect(text).toMatch(/historical columns and category IDs may change/i);
    expect(text).toMatch(/completed and incomplete submissions/i);
    expect(text).toMatch(/original answers are not changed/i);
    expect(text).toMatch(/exports stay unavailable until a rebuild succeeds/i);
    expect(handlePrepare).not.toHaveBeenCalled();
  });

  it("does not prepare when the confirmation is cancelled", async () => {
    // Arrange
    const handlePrepare = renderHarness(true);

    // Act
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

    // Assert
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(handlePrepare).not.toHaveBeenCalled();
  });

  it("prepares once the editor confirms", async () => {
    // Arrange
    const handlePrepare = renderHarness(true);

    // Act
    fireEvent.click(
      await screen.findByRole("button", { name: "Run full recompile" }),
    );

    // Assert
    expect(handlePrepare).toHaveBeenCalledOnce();
  });

  it("prepares once when the editor double-clicks the confirm button", async () => {
    // Arrange
    keepClosingDialogsMounted();
    const handlePrepare = renderHarness(true);
    const run = await screen.findByRole("button", {
      name: "Run full recompile",
    });

    // Act
    fireEvent.click(run);
    fireEvent.click(run);

    // Assert
    expect(run.isConnected).toBe(true);
    expect(handlePrepare).toHaveBeenCalledOnce();
  });

  it("does nothing when asked again while a prepare is running", () => {
    // Act
    const handlePrepare = renderHarness(true, true);

    // Assert
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(handlePrepare).not.toHaveBeenCalled();
  });
});
