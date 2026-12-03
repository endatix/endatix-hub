import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EndatixApi } from "@/lib/endatix-api";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { rebuildEveryScope } from "../rebuild-every-scope.server";

const backfillSubmissions = vi.fn();
const api = { reporting: { backfillSubmissions } } as unknown as EndatixApi;

function page(counts: {
  processed?: number;
  skipped?: number;
  failed?: number;
  next?: string;
  failedIds?: string[];
}) {
  return ApiResult.success({
    processed: counts.processed ?? 0,
    skipped: counts.skipped ?? 0,
    failed: counts.failed ?? 0,
    hasMore: counts.next !== undefined,
    nextAfterSubmissionId: counts.next ?? null,
    failedSubmissionIds: counts.failedIds ?? [],
  });
}

const scopesCalled = () =>
  backfillSubmissions.mock.calls.map(([, request]) => [
    request.completionScope,
    request.afterSubmissionId,
    request.force,
  ]);

describe("rebuildEveryScope", () => {
  beforeEach(() => {
    backfillSubmissions.mockReset().mockResolvedValue(page({}));
  });

  it("forces completed, then incomplete, paging each to the end", async () => {
    // Arrange
    backfillSubmissions
      .mockResolvedValueOnce(page({ processed: 2, next: "9" }))
      .mockResolvedValueOnce(page({ processed: 1 }))
      .mockResolvedValueOnce(page({ processed: 3 }));

    // Act
    const run = await rebuildEveryScope(api, "100");

    // Assert
    expect(scopesCalled()).toEqual([
      ["completed", undefined, true],
      ["completed", "9", true],
      ["incomplete", undefined, true],
    ]);
    expect(Result.isSuccess(run) && run.value).toEqual({
      summary: expect.objectContaining({ processed: 6, finished: true }),
      report:
        "Completed submissions: 3 processed, 0 skipped, 0 failed. Incomplete submissions: 3 processed, 0 skipped, 0 failed.",
    });
  });

  it("stops at a scope that errors and says the next scope did not start", async () => {
    // Arrange
    backfillSubmissions
      .mockResolvedValueOnce(page({ processed: 4, skipped: 1, next: "7" }))
      .mockResolvedValueOnce(ApiResult.networkError("Backfill unavailable"));

    // Act
    const run = await rebuildEveryScope(api, "100");

    // Assert
    expect(scopesCalled()).toHaveLength(2);
    expect(Result.isError(run) && run.message).toMatch(
      /^Completed submissions: .*4 processed, 1 skipped, 0 failed\. Incomplete submissions: not started\.$/,
    );
  });

  it("keeps the failed rows of a finished scope when the next scope errors", async () => {
    // Arrange
    backfillSubmissions
      .mockResolvedValueOnce(
        page({ processed: 3, failed: 1, failedIds: ["11"] }),
      )
      .mockResolvedValueOnce(page({ failed: 1, failedIds: ["21"], next: "21" }))
      .mockResolvedValueOnce(ApiResult.networkError("Backfill unavailable"));

    // Act
    const run = await rebuildEveryScope(api, "100");

    // Assert
    expect(run).toMatchObject({ failed: 2, failedSubmissionIds: ["11", "21"] });
    expect(run).not.toHaveProperty("partial");
  });

  it("does not start the incomplete scope when the completed scope hits the batch cap", async () => {
    // Arrange
    backfillSubmissions.mockResolvedValue(page({ processed: 1, next: "next" }));

    // Act
    const run = await rebuildEveryScope(api, "100");

    // Assert
    expect(scopesCalled()).toHaveLength(100);
    expect(scopesCalled().every(([scope]) => scope === "completed")).toBe(true);
    expect(Result.isSuccess(run) && run.value).toMatchObject({
      summary: { finished: false },
      report:
        "Completed submissions: 100 processed, 0 skipped, 0 failed. Incomplete submissions: not started.",
    });
  });

  it("lists at most 50 failed submissions and counts them all", async () => {
    // Arrange
    const ids = Array.from({ length: 60 }, (_, index) => String(index + 1));
    backfillSubmissions.mockResolvedValueOnce(
      page({ failed: 60, failedIds: ids }),
    );

    // Act
    const run = await rebuildEveryScope(api, "100");

    // Assert
    const summary = Result.isSuccess(run) ? run.value.summary : undefined;
    expect(summary?.failed).toBe(60);
    expect(summary?.failedSubmissionIds).toEqual(ids.slice(0, 50));
  });
});
