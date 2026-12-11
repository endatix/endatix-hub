import { editSubmissionByAccessTokenAction } from "@/features/public-submissions/edit/edit-submission-by-access-token.action";
import { ApiResult, EndatixApi, ERROR_CODE } from "@/lib/endatix-api";
import {
  EDIT_LINK_EXPIRED_MESSAGE,
  EDIT_LINK_SAVE_FAILED_MESSAGE,
} from "@/features/public-submissions/edit/edit-submission-by-access-token.use-case";
import { Result } from "@/lib/result";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { updateByAccessToken, logError } = vi.hoisted(() => ({
  updateByAccessToken: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: logError, warn: vi.fn(), info: vi.fn() },
}));

vi.mock("@/lib/endatix-api", async () => {
  const actual = await vi.importActual("@/lib/endatix-api");
  return {
    ...actual,
    EndatixApi: vi.fn().mockImplementation(function () {
      return { submissions: { public: { updateByAccessToken } } };
    }),
  };
});

const FORM_ID = "1234567890";
const TOKEN = "edit-link-token";
const changes = { jsonData: '{"question1":"edited"}' };

describe("editSubmissionByAccessTokenAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("saves through the anonymous API with the link token", async () => {
    updateByAccessToken.mockResolvedValue(
      ApiResult.success({ id: "submission-1", isComplete: true }),
    );

    const result = await editSubmissionByAccessTokenAction(
      FORM_ID,
      TOKEN,
      changes,
    );

    expect(EndatixApi).toHaveBeenCalledWith();
    expect(updateByAccessToken).toHaveBeenCalledWith(FORM_ID, TOKEN, changes);
    expect(result).toEqual(Result.success({ submissionId: "submission-1" }));
  });

  it("asks for a new link and keeps the code when the API refuses an expired token", async () => {
    updateByAccessToken.mockResolvedValue(
      ApiResult.authError("Token expired", ERROR_CODE.TOKEN_EXPIRED),
    );

    const result = await editSubmissionByAccessTokenAction(
      FORM_ID,
      TOKEN,
      changes,
    );

    expect(Result.isError(result) && result).toMatchObject({
      message: EDIT_LINK_EXPIRED_MESSAGE,
      errorCode: ERROR_CODE.TOKEN_EXPIRED,
    });
  });

  it("asks for a new link when the API names an invalid access token without a code", async () => {
    updateByAccessToken.mockResolvedValue(
      ApiResult.forbiddenError("Invalid access token", ""),
    );

    const result = await editSubmissionByAccessTokenAction(
      FORM_ID,
      TOKEN,
      changes,
    );

    expect(Result.isError(result) && result.message).toBe(
      EDIT_LINK_EXPIRED_MESSAGE,
    );
  });

  it("shows the retryable failure for any other API error", async () => {
    updateByAccessToken.mockResolvedValue(
      ApiResult.forbiddenError("Edit is not permitted"),
    );

    const result = await editSubmissionByAccessTokenAction(
      FORM_ID,
      TOKEN,
      changes,
    );

    expect(Result.isError(result) && result.message).toBe(
      EDIT_LINK_SAVE_FAILED_MESSAGE,
    );
  });

  it("logs a thrown failure and returns an error result instead of throwing", async () => {
    const thrown = new Error("Endatix API URL is not configured");
    updateByAccessToken.mockRejectedValue(thrown);

    const result = await editSubmissionByAccessTokenAction(
      FORM_ID,
      TOKEN,
      changes,
    );

    expect(Result.isError(result) && result).toMatchObject({
      message: EDIT_LINK_SAVE_FAILED_MESSAGE,
      errorCode: ERROR_CODE.UNKNOWN_ERROR,
    });
    expect(logError).toHaveBeenCalledWith(
      expect.any(String),
      thrown,
      {},
      "public-submissions.updateByAccessToken",
    );
  });
});
