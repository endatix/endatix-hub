import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  FullRecompileConfirm,
  useFullRecompileConfirm,
} from "../ui/full-recompile-confirm";

function Harness(dialog: {
  fullRecompile: boolean;
  handlePrepare: () => Promise<void>;
}) {
  const recompile = useFullRecompileConfirm(dialog);
  return (
    <>
      <button type="button" onClick={recompile.request}>
        Prepare
      </button>
      <FullRecompileConfirm {...recompile.confirm} />
    </>
  );
}

function renderHarness(fullRecompile: boolean) {
  const handlePrepare = vi.fn().mockResolvedValue(undefined);
  render(
    <Harness fullRecompile={fullRecompile} handlePrepare={handlePrepare} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Prepare" }));
  return handlePrepare;
}

describe("FullRecompileConfirm", () => {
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
});
