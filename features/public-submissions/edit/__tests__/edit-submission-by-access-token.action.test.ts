import { editSubmissionByAccessTokenAction } from "@/features/public-submissions/edit/edit-submission-by-access-token.action";
import { ApiResult, EndatixApi, ERROR_CODE } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { updateByAccessToken } = vi.hoisted(() => ({
  updateByAccessToken: vi.fn(),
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

  it("keeps the error code when the API refuses an expired token", async () => {
    updateByAccessToken.mockResolvedValue(
      ApiResult.authError("This link has expired.", ERROR_CODE.TOKEN_EXPIRED),
    );

    const result = await editSubmissionByAccessTokenAction(
      FORM_ID,
      TOKEN,
      changes,
    );

    expect(Result.isError(result) && result.errorCode).toBe(
      ERROR_CODE.TOKEN_EXPIRED,
    );
  });

  it("returns the API message for any other failure", async () => {
    updateByAccessToken.mockResolvedValue(
      ApiResult.forbiddenError("Edit is not permitted"),
    );

    const result = await editSubmissionByAccessTokenAction(
      FORM_ID,
      TOKEN,
      changes,
    );

    expect(Result.isError(result) && result.message).toBe(
      "Edit is not permitted",
    );
  });

  it("returns an error result instead of throwing when the call fails", async () => {
    updateByAccessToken.mockRejectedValue(new Error("socket hang up"));

    const result = await editSubmissionByAccessTokenAction(
      FORM_ID,
      TOKEN,
      changes,
    );

    expect(Result.isError(result) && result.message).toBe(
      "Failed to save changes",
    );
  });
});
