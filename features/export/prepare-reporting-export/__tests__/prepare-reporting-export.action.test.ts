import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthorizationResult } from "@/features/auth/authorization/domain/authorization-result";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { prepareReportingExportAction } from "../prepare-reporting-export.action";

const mockRequireHubAccess = vi.fn();
const mockCheckPermission = vi.fn();
const mockCompileSchema = vi.fn();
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
        compileSchema: (...args: unknown[]) => mockCompileSchema(...args),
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
    ...details,
  });

describe("prepareReportingExportAction", () => {
  beforeEach(() => {
    telemetry.error.mockClear();
    telemetry.warn.mockClear();
    mockRequireHubAccess.mockResolvedValue(undefined);
    mockCheckPermission.mockResolvedValue(AuthorizationResult.success());
    mockReportingExportFlag.mockResolvedValue(true);
    mockCompileSchema
      .mockReset()
      .mockResolvedValue(ApiResult.success({ formDefinitionId: "def-1" }));
    mockStartRebuild
      .mockReset()
      .mockResolvedValue(ApiResult.success(view({ status: "queued" })));
    mockGetCurrentRebuild
      .mockReset()
      .mockResolvedValue(ApiResult.success(view()));
  });

  it("compiles, starts a rebuild without replace, and follows it to the end", async () => {
    mockGetCurrentRebuild
      .mockResolvedValueOnce(ApiResult.success(view({ status: "running" })))
      .mockResolvedValueOnce(ApiResult.success(view()));

    const result = await prepareReportingExportAction("form-1");

    expect(mockCompileSchema).toHaveBeenCalledWith("form-1");
    expect(mockStartRebuild).toHaveBeenCalledWith("form-1", { replace: false });
    expect(mockGetCurrentRebuild).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      value: { processed: 2, skipped: 0, failed: 0 },
    });
  });

  it("starts a full recompile as one replace, with no Hub-side compile or backfill", async () => {
    const result = await prepareReportingExportAction("form-1", {
      fullRecompile: true,
    });

    expect(mockCompileSchema).not.toHaveBeenCalled();
    expect(mockStartRebuild).toHaveBeenCalledWith("form-1", { replace: true });
    expect(Result.isSuccess(result)).toBe(true);
  });

  it("follows a rebuild another tab started instead of failing on the 409", async () => {
    mockStartRebuild.mockResolvedValue(conflict("rebuild_in_progress"));

    const result = await prepareReportingExportAction("form-1");

    expect(mockGetCurrentRebuild).toHaveBeenCalled();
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

  it("identifies a failed compile and keeps the previous schema on an alias conflict", async () => {
    mockCompileSchema.mockResolvedValue(
      conflict("ReportingSchemaAliasConflict", {
        previousSchemaRetained: true,
      }),
    );

    const result = await prepareReportingExportAction("form-1");

    expect(result).toMatchObject({
      step: "compile",
      previousSchema: "retained",
    });
    expect(mockStartRebuild).not.toHaveBeenCalled();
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

    expect(result).toMatchObject({ step: "backfill", traceId: "t-500" });
    expect(telemetry.error).toHaveBeenCalledOnce();
  });
});
