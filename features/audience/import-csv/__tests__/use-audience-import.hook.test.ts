// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudienceImportStatus } from "@/lib/endatix-api/audience/types";
import { Result } from "@/lib/result";
import { getAudienceImportAction } from "../audience-import.action";
import { useAudienceImport } from "../use-audience-import.hook";
import { nextPoll, view } from "./import-panel-fixtures";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("../audience-import.action", () => ({
  getAudienceImportAction: vi.fn(),
  moveAudienceImportAction: vi.fn(),
  sendAudienceImportChunkAction: vi.fn(),
  startAudienceImportAction: vi.fn(),
}));

const checking = (checkedRowCount: number) =>
  view({ status: AudienceImportStatus.Checking, checkedRowCount });

describe("useAudienceImport polling", () => {
  beforeEach(() => {
    // Pure fake time: no poll runs unless the test advances the clock.
    vi.useFakeTimers();
    vi.mocked(getAudienceImportAction).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the shown view when a poll read fails, and shows the next read that succeeds", async () => {
    // Arrange: the current import, then two poll reads.
    vi.mocked(getAudienceImportAction)
      .mockResolvedValueOnce(Result.success(checking(1)))
      .mockResolvedValueOnce(Result.error("The import could not be read."))
      .mockResolvedValueOnce(Result.success(checking(4)));
    const { result } = renderHook(() =>
      useAudienceImport("1", { onFound: vi.fn() }),
    );
    await act(() => vi.advanceTimersByTimeAsync(0)); // the current import lands

    // Act
    await nextPoll();
    const afterFailedRead = result.current.state;
    await nextPoll();

    // Assert
    expect([afterFailedRead, result.current.state]).toEqual([
      { kind: "server", view: checking(1) },
      { kind: "server", view: checking(4) },
    ]);
  });
});
