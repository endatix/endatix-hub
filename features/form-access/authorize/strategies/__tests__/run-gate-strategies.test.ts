import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { Result } from "@/lib/result";

const {
  mockGet,
  mockGetPublicFormAccess,
  mockGetByToken,
  mockGetByAccessToken,
  mockGetActiveFormDefinition,
} = vi.hoisted(() => ({
  mockGetActiveFormDefinition: vi.fn(),
  mockGet: vi.fn(),
  mockGetPublicFormAccess: vi.fn(),
  mockGetByToken: vi.fn(),
  mockGetByAccessToken: vi.fn(),
}));

vi.mock("@/lib/endatix-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/endatix-api")>();
  class MockEndatixApi {
    get = mockGet;
    forms = { getPublicFormAccess: mockGetPublicFormAccess };
    submissions = {
      public: {
        getByToken: mockGetByToken,
        getByAccessToken: mockGetByAccessToken,
      },
    };
  }
  return {
    ...actual,
    EndatixApi: MockEndatixApi,
  };
});

vi.mock("@/services/api", () => ({
  getActiveFormDefinition: mockGetActiveFormDefinition,
}));

import { runFormStorageGateStrategies } from "../run-gate-strategies";

describe("runFormStorageGateStrategies", () => {
  beforeEach(() => {
    mockGet.mockResolvedValue(
      ApiResult.authError("Forbidden", "FORBIDDEN", { statusCode: 403 }),
    );
    mockGetPublicFormAccess.mockResolvedValue(
      ApiResult.authError("Forbidden", "FORBIDDEN", { statusCode: 403 }),
    );
    mockGetByToken.mockResolvedValue(
      ApiResult.authError("Forbidden", "FORBIDDEN", { statusCode: 403 }),
    );
    mockGetByAccessToken.mockResolvedValue(
      ApiResult.authError("Forbidden", "FORBIDDEN", { statusCode: 403 }),
    );
  });

  it("falls through hub policy failure to anonymous public form", async () => {
    mockGetPublicFormAccess.mockResolvedValue(
      ApiResult.authError("Forbidden", "FORBIDDEN", { statusCode: 403 }),
    );
    mockGet.mockResolvedValue(ApiResult.success({}));

    const result = await runFormStorageGateStrategies(
      { formId: "100" },
      { hubAccessToken: "hub-jwt" },
    );

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.value.isPublicForm).toBe(true);
    }
  });

  it("returns forbidden when all strategies fail", async () => {
    const result = await runFormStorageGateStrategies({ formId: "100" }, {});

    expect(Result.isError(result)).toBe(true);
    if (Result.isError(result)) {
      expect(result.message).toBe("Form access denied");
    }
  });

  describe("withDefinition", () => {
    const viewPolicy = { formPermissions: ["form.file.view"], submissionPermissions: [] };

    beforeEach(() => {
      mockGetActiveFormDefinition.mockResolvedValue({ jsonData: "{}" });
    });

    it("form policy loads the active definition once", async () => {
      mockGetPublicFormAccess.mockResolvedValue(ApiResult.success(viewPolicy));

      const result = await runFormStorageGateStrategies(
        { formId: "100" },
        { hubAccessToken: "hub-jwt", withDefinition: true },
      );

      expect(mockGetActiveFormDefinition).toHaveBeenCalledExactlyOnceWith("100", true);
      expect(Result.isSuccess(result) && result.value.definitionJson).toBe("{}");
    });

    it("a submission token loads the active definition once", async () => {
      mockGetByToken.mockResolvedValue(ApiResult.success({ id: "7" }));

      const result = await runFormStorageGateStrategies(
        { formId: "100", token: "submission-token", tokenType: "SubmissionToken" },
        { withDefinition: true },
      );

      expect(mockGetActiveFormDefinition).toHaveBeenCalledExactlyOnceWith("100", true);
      expect(Result.isSuccess(result) && result.value.definitionJson).toBe("{}");
    });

    it("keeps a failed definition read on the access result", async () => {
      const loadError = new Error("API down");
      mockGetActiveFormDefinition.mockRejectedValue(loadError);
      mockGetPublicFormAccess.mockResolvedValue(ApiResult.success(viewPolicy));

      const result = await runFormStorageGateStrategies(
        { formId: "100" },
        { hubAccessToken: "hub-jwt", withDefinition: true },
      );

      expect(Result.isSuccess(result) && result.value.definitionJson).toEqual({ loadError });
    });

    it("does not load the definition without the flag", async () => {
      mockGetPublicFormAccess.mockResolvedValue(ApiResult.success(viewPolicy));
      mockGetByToken.mockResolvedValue(ApiResult.success({ id: "7" }));

      await runFormStorageGateStrategies({ formId: "100" }, { hubAccessToken: "hub-jwt" });
      await runFormStorageGateStrategies(
        { formId: "100", token: "submission-token", tokenType: "SubmissionToken" },
        {},
      );

      expect(mockGetActiveFormDefinition).not.toHaveBeenCalled();
    });
  });
});
