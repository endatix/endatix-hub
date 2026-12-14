import { describe, expect, it, vi } from "vitest";
import { PublicFormPermissions } from "../../domain/public-form-permissions";
import { ApiResult } from "@/lib/endatix-api";
import { Result } from "@/lib/result";

const { Form, Submission } = PublicFormPermissions;

const {
  mockGetActiveDefinition,
  mockGetPublicFormAccess,
  mockGetByToken,
  mockGetByAccessToken,
} = vi.hoisted(() => ({
  mockGetActiveDefinition: vi.fn(),
  mockGetPublicFormAccess: vi.fn(),
  mockGetByToken: vi.fn(),
  mockGetByAccessToken: vi.fn(),
}));

vi.mock("@/lib/endatix-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/endatix-api")>();
  class MockEndatixApi {
    forms = {
      getPublicFormAccess: mockGetPublicFormAccess,
      getActiveDefinition: mockGetActiveDefinition,
    };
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

import { authorizeFormStorageAccess } from "../authorize-form-storage-access";

describe("authorizeFormStorageAccess", () => {
  it("allows public forms via anonymous definition", async () => {
    mockGetActiveDefinition.mockResolvedValue(ApiResult.success({}));

    const result = await authorizeFormStorageAccess({ formId: "100" });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.value.isPublicForm).toBe(true);
      expect(result.value.canViewFiles).toBe(true);
    }
    expect(mockGetPublicFormAccess).not.toHaveBeenCalled();
  });

  it("denies private form without session when definition fails", async () => {
    mockGetActiveDefinition.mockResolvedValue(
      ApiResult.authError("Forbidden", "FORBIDDEN", { statusCode: 403 }),
    );

    const result = await authorizeFormStorageAccess({ formId: "100" });

    expect(Result.isError(result)).toBe(true);
    expect(mockGetPublicFormAccess).not.toHaveBeenCalled();
  });

  it("uses hub policy when definition fails and hub session is present", async () => {
    mockGetActiveDefinition.mockResolvedValue(
      ApiResult.authError("Forbidden", "FORBIDDEN", { statusCode: 403 }),
    );
    mockGetPublicFormAccess.mockResolvedValue(
      ApiResult.success({
        formId: "100",
        submissionId: null,
        formPermissions: [Form.View, Form.FileView],
        submissionPermissions: [Submission.Create, Submission.FileUpload],
        cachedAt: "",
        expiresAt: "",
        eTag: "e1",
      }),
    );

    const result = await authorizeFormStorageAccess(
      { formId: "100" },
      { hubAccessToken: "hub-jwt" },
    );

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.value.canViewFiles).toBe(true);
      expect(result.value.isPublicForm).toBe(false);
    }
    expect(mockGetPublicFormAccess).toHaveBeenCalledWith("100", {}, true);
  });

  it("allows file delete for logged-in submitter with file upload policy", async () => {
    mockGetActiveDefinition.mockResolvedValue(
      ApiResult.authError("Forbidden", "access_forbidden", { statusCode: 403 }),
    );
    mockGetPublicFormAccess.mockResolvedValue(
      ApiResult.success({
        formId: "100",
        submissionId: "200",
        formPermissions: [Form.View],
        submissionPermissions: [Submission.FileUpload],
        cachedAt: "",
        expiresAt: "",
        eTag: "e1",
      }),
    );

    const result = await authorizeFormStorageAccess(
      { formId: "100", submissionId: "200" },
      { hubAccessToken: "hub-jwt" },
    );

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.value.canUploadFiles).toBe(true);
      expect(result.value.canDeleteFiles).toBe(true);
      expect(result.value.submissionId).toBe("200");
    }
  });

  it("prefers hub policy over anonymous public form for file delete", async () => {
    mockGetActiveDefinition.mockResolvedValue(ApiResult.success({}));
    mockGetPublicFormAccess.mockResolvedValue(
      ApiResult.success({
        formId: "100",
        submissionId: "200",
        formPermissions: [Form.FileDelete],
        submissionPermissions: [Submission.FileDelete],
        cachedAt: "",
        expiresAt: "",
        eTag: "e1",
      }),
    );

    const result = await authorizeFormStorageAccess(
      { formId: "100", submissionId: "200" },
      { hubAccessToken: "hub-jwt" },
    );

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.value.canDeleteFiles).toBe(true);
      expect(result.value.isPublicForm).toBe(false);
    }
    expect(mockGetPublicFormAccess).toHaveBeenCalled();
  });

  it("uses submission token path without policy call", async () => {
    mockGetByToken.mockResolvedValue(ApiResult.success({ id: "200" }));

    const result = await authorizeFormStorageAccess({
      formId: "100",
      token: "sub-token",
      tokenType: "SubmissionToken",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.value.submissionId).toBe("200");
    }
    expect(mockGetActiveDefinition).not.toHaveBeenCalled();
    expect(mockGetPublicFormAccess).not.toHaveBeenCalled();
  });

  it("allows file upload and delete for incomplete submit access tokens", async () => {
    mockGetByAccessToken.mockResolvedValue(
      ApiResult.success({ id: "200", isComplete: false }),
    );

    const result = await authorizeFormStorageAccess({
      formId: "100",
      submissionId: "200",
      token: "200.1781332119.s.signature",
      tokenType: "AccessToken",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.value.canViewFiles).toBe(true);
      expect(result.value.canUploadFiles).toBe(true);
      expect(result.value.canDeleteFiles).toBe(true);
      expect(result.value.submissionId).toBe("200");
    }
    expect(mockGetByAccessToken).toHaveBeenCalledWith(
      "100",
      "200.1781332119.s.signature",
    );
  });

  it("denies file upload and delete for completed submit access tokens", async () => {
    mockGetByAccessToken.mockResolvedValue(
      ApiResult.success({ id: "200", isComplete: true }),
    );

    const result = await authorizeFormStorageAccess({
      formId: "100",
      submissionId: "200",
      token: "200.1781332119.s.signature",
      tokenType: "AccessToken",
    });

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.value.canViewFiles).toBe(true);
      expect(result.value.canUploadFiles).toBe(false);
      expect(result.value.canDeleteFiles).toBe(false);
      expect(result.value.submissionId).toBe("200");
    }
  });
});
