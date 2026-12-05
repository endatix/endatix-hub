// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { ErrorType, Kind } from "@/lib/result";

it("a refused retry after reload preserves interruption until a rebuild succeeds", async () => {
  // Arrange: reload the JavaScript runtime but keep the tab's session storage.
  const key = "export-prepare:42";
  const before = await import("../prepare-recovery");
  before.startPrepare(key);
  vi.resetModules();
  const after = await import("../prepare-recovery");
  expect(after.readPrepareFailure(key)).toMatchObject(after.unconfirmed);

  // Act & Assert
  after.finishPrepare(after.startPrepare(key), {
    kind: Kind.Error,
    errorType: ErrorType.Error,
    message: "Permission required",
    step: "refused",
  });
  expect(after.readPrepareFailure(key)).toMatchObject(after.unconfirmed);
  after.finishPrepare(after.startPrepare(key), null);
  expect(after.readPrepareFailure(key)).toBeNull();
});

it("a partial rebuild keeps its failed rows after reload", async () => {
  // Arrange
  const key = "export-prepare:43";
  const before = await import("../prepare-recovery");
  const failure = {
    kind: Kind.Error as const,
    errorType: ErrorType.Error,
    message: "1 failed.",
    step: "backfill" as const,
    partial: true as const,
    failed: 1,
    failedSubmissionIds: ["11"],
  };
  before.finishPrepare(before.startPrepare(key), failure);

  // Act
  vi.resetModules();
  const after = await import("../prepare-recovery");

  // Assert
  expect(after.readPrepareFailure(key)).toMatchObject({
    partial: true,
    failed: 1,
    failedSubmissionIds: ["11"],
  });
});
