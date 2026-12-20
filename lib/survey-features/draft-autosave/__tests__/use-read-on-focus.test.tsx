// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReadOnFocus } from "../use-read-on-focus";

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

const focus = () => window.dispatchEvent(new Event("focus"));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  setVisibility("visible");
  vi.useRealTimers();
});

describe("useReadOnFocus", () => {
  it("never reads on a timer, and not on mount", async () => {
    // Arrange
    const read = vi.fn(async () => 7);
    renderHook(() => useReadOnFocus("draft", read, vi.fn()));

    // Act
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    // Assert
    expect(read).not.toHaveBeenCalled();
  });

  it("reads when the window takes focus and hands the value over", async () => {
    // Arrange
    const read = vi.fn(async () => 7);
    const receive = vi.fn();
    renderHook(() => useReadOnFocus("draft", read, receive));

    // Act
    await act(async () => focus());

    // Assert
    expect(read).toHaveBeenCalledOnce();
    expect(receive).toHaveBeenCalledWith(7);
  });

  it("reads when the tab shows again, not when it hides", async () => {
    // Arrange
    const read = vi.fn(async () => 1);
    renderHook(() => useReadOnFocus("draft", read, vi.fn()));

    // Act
    await act(async () => setVisibility("hidden"));
    const whileHidden = read.mock.calls.length;
    await act(async () => setVisibility("visible"));

    // Assert
    expect(whileHidden).toBe(0);
    expect(read).toHaveBeenCalledOnce();
  });

  it("keeps one read outstanding when focus and visibility arrive together", async () => {
    // Arrange
    const pending = Promise.withResolvers<number>();
    const read = vi.fn(() => pending.promise);
    renderHook(() => useReadOnFocus("draft", read, vi.fn()));

    // Act
    await act(async () => {
      setVisibility("visible");
      focus();
    });

    // Assert
    expect(read).toHaveBeenCalledOnce();
    pending.resolve(1);
  });

  it("resolves a retry during a read only once that read has been received", async () => {
    // Arrange
    const pending = Promise.withResolvers<number>();
    const read = vi.fn(() => pending.promise);
    const receive = vi.fn();
    const { result } = renderHook(() => useReadOnFocus("draft", read, receive));
    await act(async () => focus());

    // Act
    let retried = false;
    const retry = result.current().then(() => {
      retried = true;
    });
    await act(() => vi.advanceTimersByTimeAsync(0));
    const beforeReply = retried;
    pending.resolve(3);
    await act(() => retry);

    // Assert
    expect(beforeReply).toBe(false);
    expect(receive).toHaveBeenCalledExactlyOnceWith(3);
    expect(read).toHaveBeenCalledOnce();
  });

  it("drops a late reply after the watch stops, and stops listening", async () => {
    // Arrange
    const pending = Promise.withResolvers<number>();
    const read = vi.fn(() => pending.promise);
    const receive = vi.fn();
    const { result, unmount } = renderHook(() =>
      useReadOnFocus("draft", read, receive),
    );
    await act(async () => focus());

    // Act
    unmount();
    await act(async () => pending.resolve(3));
    await result.current();
    await act(async () => focus());

    // Assert
    expect(receive).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledOnce();
  });

  it("does not listen without a key, and a retry reads at once while watching", async () => {
    // Arrange
    const read = vi.fn(async () => 2);
    const receive = vi.fn();
    const idle = renderHook(() => useReadOnFocus(null, read, receive));
    await act(async () => focus());
    idle.unmount();
    const { result } = renderHook(() => useReadOnFocus("draft", read, receive));

    // Act
    await act(() => result.current());

    // Assert
    expect(idle.result.current).toBeTypeOf("function");
    expect(read).toHaveBeenCalledOnce();
    expect(receive).toHaveBeenCalledWith(2);
  });
});

describe("a failed read", () => {
  it("is read again on the next focus", async () => {
    // Arrange
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(5);
    const receive = vi.fn();
    renderHook(() => useReadOnFocus("draft", read, receive));

    // Act
    await act(async () => focus());
    await act(async () => focus());

    // Assert
    expect(read).toHaveBeenCalledTimes(2);
    expect(receive).toHaveBeenCalledExactlyOnceWith(5);
  });
});
