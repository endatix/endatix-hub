import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { followRebuild, rebuildFailure } from "../follow-rebuild.server";

const getCurrentRebuild = vi.fn();
const api = { reporting: { getCurrentRebuild } } as never;
const view = (over: Record<string, unknown> = {}) => ({
  rebuildId: "1",
  status: "completed",
  failureReason: null,
  progress: { scope: "done", processed: 1, skipped: 0, failed: 0 },
  failedSubmissionIds: [],
  traceId: null,
  resumable: false,
  ...over,
});
const boom = () =>
  ApiResult.httpStatusError(500, "Boom", undefined, { statusCode: 500 });

beforeEach(() => {
  vi.useFakeTimers();
  getCurrentRebuild.mockReset();
});
afterEach(() => vi.useRealTimers());

it("rides out a single failed read of a healthy rebuild", async () => {
  // Arrange
  getCurrentRebuild
    .mockResolvedValueOnce(boom())
    .mockResolvedValueOnce(ApiResult.success(view()));

  // Act
  const run = followRebuild(api, "1");
  await vi.advanceTimersByTimeAsync(2_000);

  // Assert
  expect(await run).toMatchObject({ value: { status: "completed" } });
});

it("stops at the deadline even when a read is still in flight", async () => {
  // Arrange
  getCurrentRebuild
    .mockResolvedValueOnce(ApiResult.success(view({ status: "running" })))
    .mockReturnValue(new Promise(() => {}));

  // Act
  const run = followRebuild(api, "1");
  await vi.advanceTimersByTimeAsync(11 * 60_000);

  // Assert
  expect(await run).toMatchObject({ statusCode: 408 });
});

it("does not pause past the deadline between reads", async () => {
  // Arrange: reads of 1.2s, so a pause starts 0.4s before the ten-minute deadline.
  getCurrentRebuild.mockImplementation(
    () =>
      new Promise((resolve) =>
        setTimeout(
          () => resolve(ApiResult.success(view({ status: "running" }))),
          1_200,
        ),
      ),
  );
  let settled = false;
  const run = followRebuild(api, "1").then((result) => {
    settled = true;
    return result;
  });

  // Act
  await vi.advanceTimersByTimeAsync(10 * 60_000);

  // Assert
  expect(settled).toBe(true);
  expect(await run).toMatchObject({ statusCode: 408 });
});

it("gives up after three failed reads in a row", async () => {
  // Arrange
  getCurrentRebuild.mockResolvedValue(boom());

  // Act
  const run = followRebuild(api, "1");
  await vi.advanceTimersByTimeAsync(10_000);

  // Assert
  expect(Result.isError(await run)).toBe(true);
  expect(getCurrentRebuild).toHaveBeenCalledTimes(3);
});

it("stops following after ten minutes and says the rebuild is still running, as an expected outcome", async () => {
  // Arrange
  getCurrentRebuild.mockResolvedValue(
    ApiResult.success(view({ status: "running" })),
  );

  // Act
  const run = followRebuild(api, "1");
  await vi.advanceTimersByTimeAsync(11 * 60_000);
  const result = await run;

  // Assert
  expect(result).toMatchObject({ statusCode: 408 });
  expect(result).toMatchObject({
    message: expect.stringMatching(/still running/),
  });
});

it("does not retry a permanent client error", async () => {
  // Arrange
  getCurrentRebuild.mockResolvedValue(
    ApiResult.httpStatusError(404, "No rebuild", undefined, {
      statusCode: 404,
    }),
  );

  // Act
  const result = await followRebuild(api, "1");

  // Assert
  expect(result).toMatchObject({ statusCode: 404 });
  expect(getCurrentRebuild).toHaveBeenCalledTimes(1);
});

it("stops at a newer rebuild instead of adopting it", async () => {
  // Arrange
  getCurrentRebuild.mockResolvedValue(
    ApiResult.success(view({ rebuildId: "2", status: "failed" })),
  );

  // Act
  const result = await followRebuild(api, "1", "1");

  // Assert
  expect(result).toMatchObject({ statusCode: 409 });
});

it("words the missing rows for one, many, and none", () => {
  // Arrange
  const failed = (count: number) =>
    rebuildFailure(
      view({
        status: "failed",
        failureReason: "submissionsFailed",
        progress: { scope: "done", processed: 1, skipped: 0, failed: count },
      }) as never,
    )?.message;

  // Act & Assert
  expect(failed(1)).toMatch(
    /^1 submission could not be prepared and is missing/,
  );
  expect(failed(3)).toMatch(
    /^3 submissions could not be prepared and are missing/,
  );
  expect(failed(0)).toMatch(/did not finish preparing/);
});
