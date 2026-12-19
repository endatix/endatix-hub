// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  POLL_INTERVAL_MS,
  usePollWhileVisible,
} from "../use-poll-while-visible";

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  setVisibility("visible");
  vi.useRealTimers();
});

describe("usePollWhileVisible", () => {
  it("reads on each interval and hands the value over", async () => {
    // Arrange
    const read = vi.fn(async () => 7);
    const receive = vi.fn();
    renderHook(() => usePollWhileVisible("draft", read, receive));

    // Act
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));

    // Assert
    expect(read).toHaveBeenCalledOnce();
    expect(receive).toHaveBeenCalledWith(7);
  });

  it("skips while the tab is hidden and reads as soon as it shows again", async () => {
    // Arrange
    const read = vi.fn(async () => 1);
    renderHook(() => usePollWhileVisible("draft", read, vi.fn()));
    setVisibility("hidden");

    // Act
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2));
    const whileHidden = read.mock.calls.length;
    await act(async () => setVisibility("visible"));

    // Assert
    expect(whileHidden).toBe(0);
    expect(read).toHaveBeenCalledOnce();
  });

  it("keeps one read outstanding at a time", async () => {
    // Arrange
    const pending = Promise.withResolvers<number>();
    const read = vi.fn(() => pending.promise);
    renderHook(() => usePollWhileVisible("draft", read, vi.fn()));

    // Act
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3));

    // Assert
    expect(read).toHaveBeenCalledOnce();
    pending.resolve(1);
  });

  it("resolves a retry during a read only once that read has been received", async () => {
    // Arrange
    const pending = Promise.withResolvers<number>();
    const read = vi.fn(() => pending.promise);
    const receive = vi.fn();
    const { result } = renderHook(() =>
      usePollWhileVisible("draft", read, receive),
    );
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));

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

  it("drops a late reply after the watch stops, and a retry then does nothing", async () => {
    // Arrange
    const pending = Promise.withResolvers<number>();
    const read = vi.fn(() => pending.promise);
    const receive = vi.fn();
    const { result, unmount } = renderHook(() =>
      usePollWhileVisible("draft", read, receive),
    );
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));

    // Act
    unmount();
    await act(async () => pending.resolve(3));
    await result.current();

    // Assert
    expect(receive).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledOnce();
  });

  it("does not poll without a key, and a retry reads at once while watching", async () => {
    // Arrange
    const read = vi.fn(async () => 2);
    const receive = vi.fn();
    const idle = renderHook(() => usePollWhileVisible(null, read, receive));
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
    const { result } = renderHook(() =>
      usePollWhileVisible("draft", read, receive),
    );

    // Act
    await act(() => result.current());

    // Assert
    expect(idle.result.current).toBeTypeOf("function");
    expect(read).toHaveBeenCalledOnce();
    expect(receive).toHaveBeenCalledWith(2);
  });
});

describe("a failed read", () => {
  it("is retried on the next tick instead of stopping the poll", async () => {
    // Arrange
    vi.useFakeTimers();
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(5);
    const receive = vi.fn();
    renderHook(() => usePollWhileVisible("draft", read, receive));

    // Act
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2));

    // Assert
    expect(read).toHaveBeenCalledTimes(2);
    expect(receive).toHaveBeenCalledExactlyOnceWith(5);
  });
});
