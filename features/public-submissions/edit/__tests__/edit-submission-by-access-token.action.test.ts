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

  it("forwards only the answers, whatever else the caller sends", async () => {
    updateByAccessToken.mockResolvedValue(
      ApiResult.success({ id: "submission-1", isComplete: true }),
    );
    const crafted = {
      ...changes,
      isComplete: false,
      metadata: '{"x":1}',
      collectionOutcome: "Rejected",
    } as unknown as typeof changes;

    await editSubmissionByAccessTokenAction(FORM_ID, TOKEN, crafted);

    expect(updateByAccessToken).toHaveBeenCalledWith(FORM_ID, TOKEN, changes);
  });

  it.each([undefined, 42, { a: 1 }])(
    "refuses non-string answers (%s) without calling the API",
    async (jsonData) => {
      const result = await editSubmissionByAccessTokenAction(FORM_ID, TOKEN, {
        jsonData,
      } as unknown as typeof changes);

      expect(updateByAccessToken).not.toHaveBeenCalled();
      expect(result).toEqual(
        Result.error(
          EDIT_LINK_SAVE_FAILED_MESSAGE,
          undefined,
          ERROR_CODE.VALIDATION_ERROR,
        ),
      );
    },
  );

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

  it("sends the respondent only the message and code, never the API's support fields", async () => {
    updateByAccessToken.mockResolvedValue(
      ApiResult.forbiddenError("Edit is not permitted", "edit_forbidden", {
        details: "Submission 42 is locked by tenant policy",
        traceId: "00-trace-01",
        statusCode: 403,
        problemTitle: "Forbidden",
        problemMediaType: "application/problem+json",
        existingId: "42",
      }),
    );

    const result = await editSubmissionByAccessTokenAction(
      FORM_ID,
      TOKEN,
      changes,
    );

    expect(Result.isError(result) && result).toMatchObject({
      message: EDIT_LINK_SAVE_FAILED_MESSAGE,
      errorCode: "edit_forbidden",
      details: undefined,
      traceId: undefined,
      statusCode: undefined,
      problemTitle: undefined,
      problemMediaType: undefined,
      existingId: undefined,
    });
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
