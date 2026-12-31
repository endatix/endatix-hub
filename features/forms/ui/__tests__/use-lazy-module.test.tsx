import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useLazyModule } from "../use-lazy-module";

describe("useLazyModule", () => {
  it("tries a failed fetch again for a new attempt, not for every render", async () => {
    // Arrange
    const load = vi.fn<() => Promise<string>>().mockRejectedValue(new Error());
    const onFail = vi.fn();
    const { rerender, result } = renderHook(
      ({ attempt }) => useLazyModule(load, attempt, () => onFail()),
      { initialProps: { attempt: 1 } },
    );
    await waitFor(() => expect(onFail).toHaveBeenCalled());

    // Act
    rerender({ attempt: 1 });

    // Assert
    expect(load).toHaveBeenCalledTimes(1);

    // Act
    load.mockResolvedValue("module");
    rerender({ attempt: 2 });

    // Assert
    await waitFor(() => expect(result.current).toBe("module"));
  });
});
