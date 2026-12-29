// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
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

  it("leaves a new read alone", () => {
    // Act
    show({ name: "Survey" });
    show({ name: "Survey" });

    // Assert
    expect(refresh).not.toHaveBeenCalled();
  });
});
