// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRefreshWhenRestored } from "../use-refresh-when-restored.hook";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

describe("useRefreshWhenRestored", () => {
  beforeEach(() => {
    refresh.mockReset();
  });

  const show = (read: object) =>
    renderHook(() => useRefreshWhenRestored(read)).unmount();

  it("reads again when a page it showed before comes back", () => {
    // Arrange
    const read = { name: "Survey" };
    show(read);

    // Act
    show(read);

    // Assert
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("is not fooled by strict mode running its effect twice", () => {
    // Act
    const read = { name: "Survey" };
    renderHook(() => useRefreshWhenRestored(read), {
      wrapper: StrictMode,
    });

    // Assert
    expect(refresh).not.toHaveBeenCalled();
  });

  it("leaves a new read alone", () => {
    // Act
    show({ name: "Survey" });
    show({ name: "Survey" });

    // Assert
    expect(refresh).not.toHaveBeenCalled();
  });

  it("waits for the writes that are still on their way", async () => {
    // Arrange
    const read = { name: "Survey" };
    show(read);
    const save = Promise.withResolvers<void>();
    const writes = () => save.promise;

    // Act
    renderHook(() => useRefreshWhenRestored(read, writes), {
      wrapper: StrictMode,
    });
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => save.resolve());

    // Assert
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("reads again after a write that failed", async () => {
    // Arrange
    const read = { name: "Survey" };
    show(read);
    const failed = Promise.reject(new Error("offline"));

    // Act
    renderHook(() => useRefreshWhenRestored(read, () => failed));
    await act(async () => {});

    // Assert
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does not read for a page left before the writes were done", async () => {
    // Arrange
    const read = { name: "Survey" };
    show(read);
    const save = Promise.withResolvers<void>();

    // Act
    renderHook(() =>
      useRefreshWhenRestored(read, () => save.promise),
    ).unmount();
    await act(async () => save.resolve());

    // Assert
    expect(refresh).not.toHaveBeenCalled();
    show(read);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
