import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthorizationResult } from "@/features/auth/authorization/domain/authorization-result";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { prepareReportingExportAction } from "../prepare-reporting-export.action";

const mockRequireHubAccess = vi.fn();
const mockCheckPermission = vi.fn();
const mockStartRebuild = vi.fn();
const mockGetCurrentRebuild = vi.fn();
const mockReportingExportFlag = vi.fn();
const telemetry = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn() }));

vi.mock("@/features/telemetry", () => ({ TelemetryLogger: telemetry }));

vi.mock("@/auth", () => ({
  auth: vi.fn().mockResolvedValue({ accessToken: "token" }),
}));

vi.mock("@/features/auth/authorization", async () => {
  const domain =
    await import("@/features/auth/authorization/domain/authorization-result");
  return {
    Permissions: { Forms: { Edit: "forms.edit" } },
    isPermissionDenied: domain.isPermissionDenied,
    authorization: vi.fn().mockResolvedValue({
      requireHubAccess: (...args: unknown[]) => mockRequireHubAccess(...args),
      checkPermission: (...args: unknown[]) => mockCheckPermission(...args),
    }),
  };
});

vi.mock("@/lib/feature-flags/flags", () => ({
  reportingExportFlag: (...args: unknown[]) => mockReportingExportFlag(...args),
}));

vi.mock("@/lib/endatix-api", () => ({
  EndatixApi: vi.fn().mockImplementation(function () {
    return {
      reporting: {
        startRebuild: (...args: unknown[]) => mockStartRebuild(...args),
        getCurrentRebuild: (...args: unknown[]) =>
          mockGetCurrentRebuild(...args),
      },
    };
  }),
}));

const view = (over: Record<string, unknown> = {}) => ({
  rebuildId: "9",
  status: "completed",
  failureReason: null,
  progress: { scope: "done", processed: 2, skipped: 0, failed: 0 },
  failedSubmissionIds: [],
  traceId: null,
  resumable: false,
  ...over,
});
const conflict = (code: string, details = {}) =>
  ApiResult.httpStatusError(409, "Conflict", code, {
    statusCode: 409,
    existingId: "9",
    ...details,
  });

describe("prepareReportingExportAction", () => {
  beforeEach(() => {
    telemetry.error.mockClear();
    telemetry.warn.mockClear();
    mockRequireHubAccess.mockResolvedValue(undefined);
    mockCheckPermission.mockResolvedValue(AuthorizationResult.success());
    mockReportingExportFlag.mockResolvedValue(true);
    mockStartRebuild
      .mockReset()
      .mockResolvedValue(ApiResult.success(view({ status: "queued" })));
    mockGetCurrentRebuild
      .mockReset()
      .mockResolvedValue(ApiResult.success(view()));
  });

  it("starts a rebuild without replace, with no separate compile, and follows it to the end", async () => {
    mockGetCurrentRebuild
      .mockResolvedValueOnce(ApiResult.success(view({ status: "running" })))
      .mockResolvedValueOnce(ApiResult.success(view()));

    const result = await prepareReportingExportAction("form-1");

    expect(mockStartRebuild).toHaveBeenCalledWith("form-1", {
      replace: false,
      scopes: ["completed"],
    });
    expect(mockGetCurrentRebuild).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      value: { processed: 2, skipped: 0, failed: 0 },
    });
  });

  it("covers both scopes when it retries after a failure", async () => {
    await prepareReportingExportAction("form-1", { allScopes: true });

    expect(mockStartRebuild).toHaveBeenCalledWith("form-1", {
      replace: false,
    });
  });

  it("starts a full recompile as one replace, with no Hub-side compile or backfill", async () => {
    const result = await prepareReportingExportAction("form-1", {
      fullRecompile: true,
    });

    expect(mockStartRebuild).toHaveBeenCalledWith("form-1", { replace: true });
    expect(Result.isSuccess(result)).toBe(true);
  });

  it("follows a rebuild another tab started instead of failing on the 409", async () => {
    mockStartRebuild.mockResolvedValue(conflict("rebuild_in_progress"));

    const result = await prepareReportingExportAction("form-1");

    expect(mockGetCurrentRebuild).toHaveBeenCalled();
    expect(Result.isSuccess(result)).toBe(true);
  });

  it.each([
    [
      "an ordinary rebuild",
      { mode: { replace: false, force: false, scopes: [] } },
    ],
    ["a rebuild whose mode the API did not say", {}],
  ])(
    "does not report success when a full recompile only joined %s",
    async (_name, over) => {
      mockStartRebuild.mockResolvedValue(conflict("rebuild_in_progress"));
      mockGetCurrentRebuild.mockResolvedValue(ApiResult.success(view(over)));

      const result = await prepareReportingExportAction("form-1", {
        fullRecompile: true,
      });

      expect(result).toMatchObject({ step: "start", statusCode: 409 });
    },
  );

  it("treats an ordinary prepare that came back as a replace as a success", async () => {
    // The API reports a Full recompile when the compile cleared a form that had no real submissions.
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.success(
        view({
          mode: {
            replace: true,
            force: true,
            scopes: ["completed", "incomplete"],
          },
        }),
      ),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(result).toMatchObject({ value: { failed: 0 } });
  });

  it("accepts a full recompile that joined another replace", async () => {
    mockStartRebuild.mockResolvedValue(conflict("rebuild_in_progress"));
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.success(
        view({ mode: { replace: true, force: true, scopes: [] } }),
      ),
    );

    const result = await prepareReportingExportAction("form-1", {
      fullRecompile: true,
    });

    expect(Result.isSuccess(result)).toBe(true);
  });

  it("reports a rebuild that failed submissions as partial, with rows and support reference", async () => {
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.success(
        view({
          status: "failed",
          failureReason: "submissionsFailed",
          progress: { scope: "done", processed: 8, skipped: 0, failed: 2 },
          failedSubmissionIds: [11, "12"],
          traceId: "trace-1",
        }),
      ),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(result).toMatchObject({
      step: "backfill",
      partial: true,
      failed: 2,
      failedSubmissionIds: ["11", "12"],
      traceId: "trace-1",
    });
  });

  it("reports a stopped rebuild as not partial, so a rebuild can continue it", async () => {
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.success(view({ status: "failed", failureReason: "stopped" })),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(result).toMatchObject({ step: "backfill" });
    expect(result).not.toHaveProperty("partial");
  });

  it("keeps the previous schema when an ordinary prepare's start hits an alias conflict", async () => {
    mockStartRebuild.mockResolvedValue(
      conflict("ReportingSchemaAliasConflict", {
        previousSchemaRetained: true,
      }),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(result).toMatchObject({
      step: "compile",
      previousSchema: "retained",
    });
  });

  it("identifies a refused full recompile start as the compile step", async () => {
    mockStartRebuild.mockResolvedValue(
      conflict("ReportingSchemaAliasConflict", {
        previousSchemaRetained: true,
      }),
    );

    const result = await prepareReportingExportAction("form-1", {
      fullRecompile: true,
    });

    expect(result).toMatchObject({
      step: "compile",
      previousSchema: "retained",
    });
  });

  it("refuses a full recompile, calling nothing, when the user cannot edit forms", async () => {
    mockCheckPermission.mockResolvedValue(AuthorizationResult.forbidden());

    const result = await prepareReportingExportAction("form-1", {
      fullRecompile: true,
    });

    expect(result).toMatchObject({ step: "refused" });
    expect(mockStartRebuild).not.toHaveBeenCalled();
  });

  it("does not check form edit when not recompiling", async () => {
    await prepareReportingExportAction("form-1");

    expect(mockCheckPermission).not.toHaveBeenCalled();
  });

  it("logs an unexpected start failure under the support reference it returns", async () => {
    mockStartRebuild.mockResolvedValue(
      ApiResult.httpStatusError(500, "Boom", undefined, {
        statusCode: 500,
        traceId: "t-500",
      }),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(result).toMatchObject({ step: "unconfirmed", traceId: "t-500" });
    expect(telemetry.error).toHaveBeenCalledOnce();
  });
});

describe("prepareReportingExportAction when a start may have run", () => {
  beforeEach(() => {
    mockRequireHubAccess.mockResolvedValue(undefined);
    mockCheckPermission.mockResolvedValue(AuthorizationResult.success());
    mockReportingExportFlag.mockResolvedValue(true);
    mockStartRebuild.mockReset();
    mockGetCurrentRebuild.mockReset();
  });

  it.each([
    [
      "a server error",
      ApiResult.httpStatusError(500, "No", undefined, { statusCode: 500 }),
    ],
    [
      "a missing status",
      ApiResult.httpStatusError(0, "Network", undefined, {}),
    ],
  ])("does not claim nothing ran after %s", async (_name, response) => {
    mockStartRebuild.mockResolvedValue(response);

    const result = await prepareReportingExportAction("form-1", {
      fullRecompile: true,
    });

    expect(result).toMatchObject({ step: "unconfirmed" });
    expect(mockGetCurrentRebuild).not.toHaveBeenCalled();
  });

  it("starts again once when the 409 names no rebuild, then follows its own", async () => {
    mockStartRebuild
      .mockResolvedValueOnce(
        ApiResult.httpStatusError(409, "Conflict", "rebuild_in_progress", {
          statusCode: 409,
          existingId: "",
        }),
      )
      .mockResolvedValueOnce(ApiResult.success({ rebuildId: "9" }));
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.success(view({ rebuildId: "9" })),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(mockStartRebuild).toHaveBeenCalledTimes(2);
    expect(Result.isSuccess(result)).toBe(true);
  });

  it("stops after one more start when the 409 still names no rebuild", async () => {
    mockStartRebuild.mockResolvedValue(
      ApiResult.httpStatusError(409, "Conflict", "rebuild_in_progress", {
        statusCode: 409,
        existingId: "",
      }),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(mockStartRebuild).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ step: "start", statusCode: 409 });
    expect(mockGetCurrentRebuild).not.toHaveBeenCalled();
  });

  it("does not report success when a retry for both scopes only joined a completed-only rebuild", async () => {
    // Arrange
    mockStartRebuild.mockResolvedValue(conflict("rebuild_in_progress"));
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.success(
        view({ mode: { replace: false, force: false, scopes: ["completed"] } }),
      ),
    );

    // Act
    const result = await prepareReportingExportAction("form-1", {
      allScopes: true,
    });

    // Assert
    expect(result).toMatchObject({ step: "start", statusCode: 409 });
  });

  it("accepts a retry for both scopes that joined a rebuild covering both", async () => {
    // Arrange
    mockStartRebuild.mockResolvedValue(conflict("rebuild_in_progress"));
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.success(
        view({
          mode: {
            replace: false,
            force: false,
            scopes: ["completed", "incomplete"],
          },
        }),
      ),
    );

    // Act
    const result = await prepareReportingExportAction("form-1", {
      allScopes: true,
    });

    // Assert
    expect(Result.isSuccess(result)).toBe(true);
  });

  it("reports a failed rebuild a full recompile joined before the joined-mode mismatch", async () => {
    mockStartRebuild.mockResolvedValue(conflict("rebuild_in_progress"));
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.success(
        view({
          status: "failed",
          failureReason: "stopped",
          mode: { replace: false, force: false, scopes: [] },
        }),
      ),
    );

    const result = await prepareReportingExportAction("form-1", {
      fullRecompile: true,
    });

    expect(result).toMatchObject({ step: "backfill" });
  });
});

describe("prepareReportingExportAction when it cannot proceed", () => {
  beforeEach(() => {
    mockRequireHubAccess.mockResolvedValue(undefined);
    mockCheckPermission.mockResolvedValue(AuthorizationResult.success());
    mockReportingExportFlag.mockResolvedValue(true);
    mockStartRebuild.mockReset();
    mockGetCurrentRebuild.mockReset();
  });

  it("refuses, starting nothing, when reporting export is off", async () => {
    mockReportingExportFlag.mockResolvedValue(false);

    const result = await prepareReportingExportAction("form-1");

    expect(result).toMatchObject({ step: "refused" });
    expect(mockStartRebuild).not.toHaveBeenCalled();
  });

  it("reports a rebuild it cannot read as unconfirmed, without inventing a support reference", async () => {
    mockReportingExportFlag.mockResolvedValue(true);
    mockStartRebuild.mockResolvedValue(ApiResult.success(view()));
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.httpStatusError(500, "Boom", undefined, { statusCode: 500 }),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(result).toMatchObject({ step: "status" });
    expect((result as { traceId?: string }).traceId).toBeUndefined();
  });
});

describe("prepareReportingExportAction following its own rebuild", () => {
  beforeEach(() => {
    mockRequireHubAccess.mockResolvedValue(undefined);
    mockCheckPermission.mockResolvedValue(AuthorizationResult.success());
    mockReportingExportFlag.mockResolvedValue(true);
    mockStartRebuild.mockReset();
    mockGetCurrentRebuild.mockReset();
  });

  it("does not adopt a newer rebuild that replaced ours", async () => {
    mockStartRebuild.mockResolvedValue(
      ApiResult.success(view({ rebuildId: "9", status: "queued" })),
    );
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.success(
        view({ rebuildId: "10", status: "failed", failureReason: "stopped" }),
      ),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(result).toMatchObject({ step: "status", statusCode: 409 });
    expect(result).not.toHaveProperty("partial");
  });

  it("follows the rebuild named by the 409 and ignores a different one", async () => {
    mockStartRebuild.mockResolvedValue(
      ApiResult.httpStatusError(409, "In progress", "rebuild_in_progress", {
        statusCode: 409,
        existingId: "5",
      }),
    );
    mockGetCurrentRebuild.mockResolvedValue(
      ApiResult.success(view({ rebuildId: "6" })),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(result).toMatchObject({ step: "status", statusCode: 409 });
  });

  it.each([
    [404, "route or form not found"],
    [403, "forbidden"],
    [400, "bad request"],
  ])(
    "reports a %i on start as not started, never as missing submissions (%s)",
    async (status) => {
      mockStartRebuild.mockResolvedValue(
        ApiResult.httpStatusError(status, "No", undefined, {
          statusCode: status,
        }),
      );

      const result = await prepareReportingExportAction("form-1");

      expect(result).toMatchObject({ step: "start" });
      expect(mockGetCurrentRebuild).not.toHaveBeenCalled();
    },
  );
});
