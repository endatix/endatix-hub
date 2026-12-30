// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useLateValue } from "../use-late-value.hook";

describe("useLateValue", () => {
  it("shows the fallback until the value arrives", async () => {
    const promise = Promise.resolve("late");
    const { result } = renderHook(() => useLateValue(promise, "early"));
    expect(result.current).toBe("early");
    await act(() => promise);
    expect(result.current).toBe("late");
  });

  it("keeps the fallback when the value never arrives because the read failed", async () => {
    const promise = Promise.reject(new Error("read failed"));
    const { result } = renderHook(() => useLateValue(promise, "early"));
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    expect(result.current).toBe("early");
  });
});
