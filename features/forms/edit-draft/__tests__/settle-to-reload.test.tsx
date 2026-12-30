// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useLeaveDesigner } from "../use-leave-designer";

it("waits again when an edit arrives while it waits for the guard to go", async () => {
  // Arrange
  let isUnsaved = true;
  const settle = vi.fn(async () => true);
  const risk = () => ({ isStarting: false, isUnsaved });
  const { result, rerender } = renderHook(() =>
    useLeaveDesigner({ isUnsaved, isStarting: false, settle, risk }),
  );
  const render = (unsaved: boolean) => {
    isUnsaved = unsaved;
    rerender();
  };
  const ready = vi.fn();
  // The second save sends an edit that had arrived, and React shows it as unsaved first.
  settle.mockImplementationOnce(async () => true);
  settle.mockImplementationOnce(async () => {
    render(true);
    return true;
  });

  // Act
  await act(async () => {
    void result.current.settleToReload().then(ready);
  });
  await act(async () => render(false));
  const readyWhileGuarded = ready.mock.calls.length;
  await act(async () => render(false));

  // Assert
  expect(readyWhileGuarded).toBe(0);
  expect(ready).toHaveBeenCalledExactlyOnceWith(true);
});
