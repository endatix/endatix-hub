import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ErrorType, Kind, Result } from "@/lib/result";
import { prepareReportingExportAction } from "../../prepare-reporting-export";
import { usePrepareAttempt } from "../use-prepare-attempt.hook";

vi.mock("../../prepare-reporting-export", () => ({
  prepareReportingExportAction: vi.fn(),
}));
const server = vi.mocked(prepareReportingExportAction);
const failed = {
  kind: Kind.Error,
  errorType: ErrorType.Error,
  step: "backfill",
  message: "One row failed",
} as const;
const refusal = { ...failed, step: "refused" } as const;

it("keeps a failure in memory only, and clears it when a prepare succeeds", async () => {
  // Arrange
  const view = renderHook(() => usePrepareAttempt("42"));
  server.mockResolvedValueOnce(failed);
  server.mockResolvedValueOnce(
    Result.success({ processed: 1, skipped: 0, failed: 0 }),
  );

  // Act & Assert
  await act(() => view.result.current.prepare(true));
  expect(view.result.current.failure).toMatchObject(failed);
  expect(view.result.current.requiresRepair()).toBe(true);
  expect(sessionStorage).toHaveLength(0);
  await act(() => view.result.current.prepare(false));
  expect(view.result.current.failure).toBeNull();
});

it("treats a thrown action as unconfirmed and a refusal as no repair", async () => {
  // Arrange
  const view = renderHook(() => usePrepareAttempt("42"));
  server.mockRejectedValueOnce(new Error("network"));
  server.mockResolvedValueOnce(refusal);

  // Act & Assert
  await act(() => view.result.current.prepare(false));
  expect(view.result.current.failure?.message).toMatch(
    /could not be confirmed/i,
  );
  await act(() => view.result.current.prepare(false));
  expect(view.result.current.requiresRepair()).toBe(false);
  act(() => view.result.current.forgetRefusal());
  expect(view.result.current.failure).toBeNull();
});
