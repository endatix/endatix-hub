import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useUnmountCleanup } from "../use-unmount-cleanup.hook";

describe("useUnmountCleanup", () => {
  it("runs the kept cleanup when the component unmounts", () => {
    // Arrange
    const cleanup = vi.fn();
    const { result, unmount } = renderHook(() => useUnmountCleanup());
    result.current(cleanup);

    // Act
    unmount();

    // Assert
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it("runs a cleanup at once when it arrives after unmount", () => {
    // Arrange
    const cleanup = vi.fn();
    const { result, unmount } = renderHook(() => useUnmountCleanup());
    const keep = result.current;
    unmount();

    // Act
    keep(cleanup);

    // Assert
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it("does not run the cleanup while the component stays mounted", () => {
    // Arrange
    const cleanup = vi.fn();
    const { result, rerender } = renderHook(() => useUnmountCleanup());

    // Act
    result.current(cleanup);
    rerender();

    // Assert
    expect(cleanup).not.toHaveBeenCalled();
  });
});
