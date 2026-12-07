// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AudienceImportStatus,
  type AudienceImportView,
} from "@/lib/endatix-api/audience/types";
import { Result } from "@/lib/result";
import { getAudienceImportAction } from "../audience-import.action";
import {
  POLL_INTERVAL_MS,
  useAudienceImport,
} from "../use-audience-import.hook";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("../audience-import.action", () => ({
  getAudienceImportAction: vi.fn(),
  moveAudienceImportAction: vi.fn(),
  sendAudienceImportChunkAction: vi.fn(),
  startAudienceImportAction: vi.fn(),
}));

function checking(checkedRowCount: number): AudienceImportView {
  return {
    importId: "7",
    status: AudienceImportStatus.Checking,
    fileName: "panel.csv",
    isTest: false,
    upload: { rowCount: 5, chunkSize: 2, missingChunks: [] },
    runsInBackground: true,
    checkedRowCount,
    check: null,
    written: {
      writtenRowCount: 0,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      rejectedCount: 0,
    },
    rejections: [],
    failure: null,
    canResume: false,
    createdAt: "2026-10-26T10:00:00Z",
    finishedAt: null,
  };
}

/** Advances one poll interval and lets its read land. */
const nextPoll = () => act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));

describe("useAudienceImport polling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(getAudienceImportAction).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the shown view when a poll read fails, and shows the next read that succeeds", async () => {
    // Arrange
    vi.mocked(getAudienceImportAction)
      .mockResolvedValueOnce(Result.success(checking(1)))
      .mockResolvedValueOnce(Result.error("The import could not be read."))
      .mockResolvedValueOnce(Result.success(checking(4)));
    const { result } = renderHook(() =>
      useAudienceImport("1", { onFound: vi.fn() }),
    );
    await act(() => vi.advanceTimersByTimeAsync(0));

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
