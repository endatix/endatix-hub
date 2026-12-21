import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { Result } from "@/lib/result";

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
    constructor(private readonly token?: string) {}
    forms = {
      getPublicFormAccess: mockGetPublicFormAccess,
      getActiveDefinition: (formId: string) =>
        mockGetActiveDefinition(this.token, formId),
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

import { runFormStorageGateStrategies } from "../run-gate-strategies";

describe("runFormStorageGateStrategies", () => {
  beforeEach(() => {
    mockGetActiveDefinition.mockResolvedValue(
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
    mockGetActiveDefinition.mockResolvedValue(ApiResult.success({ jsonData: "{}" }));

    const result = await runFormStorageGateStrategies(
      { formId: "100" },
      { hubAccessToken: "hub-jwt" },
    );

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isSuccess(result)) {
      expect(result.value.isPublicForm).toBe(true);
    }
  });

  it("proves a form public with an anonymous definition read, even with a Hub session", async () => {
    mockGetActiveDefinition.mockResolvedValue(ApiResult.success({ jsonData: "{}" }));

    await runFormStorageGateStrategies({ formId: "100" }, { hubAccessToken: "hub-jwt" });

    expect(mockGetActiveDefinition).toHaveBeenCalledExactlyOnceWith(undefined, "100");
  });

  it("authorizes an anonymous public form without a Hub session", async () => {
    mockGetActiveDefinition.mockResolvedValue(ApiResult.success({ jsonData: "{}" }));

    const result = await runFormStorageGateStrategies({ formId: "100" }, {});

    expect(Result.isSuccess(result) && result.value).toMatchObject({
      isPublicForm: true,
      canViewFiles: true,
      definitionJson: "{}",
    });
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
      mockGetActiveDefinition.mockResolvedValue(ApiResult.success({ jsonData: "{}" }));
    });

    it("form policy loads the active definition once, with the route's credential", async () => {
      mockGetPublicFormAccess.mockResolvedValue(ApiResult.success(viewPolicy));

      const result = await runFormStorageGateStrategies(
        { formId: "100" },
        { hubAccessToken: "hub-jwt", withDefinition: true },
      );

      expect(mockGetActiveDefinition).toHaveBeenCalledExactlyOnceWith("hub-jwt", "100");
      expect(Result.isSuccess(result) && result.value.definitionJson).toBe("{}");
    });

    it("a submission token loads the active definition once", async () => {
      mockGetByToken.mockResolvedValue(ApiResult.success({ id: "7" }));

      const result = await runFormStorageGateStrategies(
        { formId: "100", token: "submission-token", tokenType: "SubmissionToken" },
        { withDefinition: true },
      );

      expect(mockGetActiveDefinition).toHaveBeenCalledExactlyOnceWith(undefined, "100");
      expect(Result.isSuccess(result) && result.value.definitionJson).toBe("{}");
    });

    it("a submission token with a Hub session reads with that session's credential", async () => {
      mockGetByToken.mockResolvedValue(ApiResult.success({ id: "7" }));

      await runFormStorageGateStrategies(
        { formId: "100", token: "submission-token", tokenType: "SubmissionToken" },
        { hubAccessToken: "hub-jwt", withDefinition: true },
      );

      expect(mockGetActiveDefinition).toHaveBeenCalledExactlyOnceWith("hub-jwt", "100");
    });

    it.each([
      {
        label: "form policy",
        gate: { formId: "100" },
        options: { hubAccessToken: "hub-jwt" },
        arrange: (): unknown => mockGetPublicFormAccess.mockResolvedValue(ApiResult.success(viewPolicy)),
        isPublicForm: false,
      },
      { label: "anonymous public form", gate: { formId: "100" }, options: {}, arrange: (): unknown => undefined, isPublicForm: true },
      {
        label: "submission token",
        gate: { formId: "100", token: "submission-token", tokenType: "SubmissionToken" as const },
        options: {},
        arrange: (): unknown => mockGetByToken.mockResolvedValue(ApiResult.success({ id: "7" })),
        isPublicForm: false,
      },
    ])("$label carries the definition's theme with it", async ({ gate, options, arrange, isPublicForm }) => {
      arrange();
      mockGetActiveDefinition.mockResolvedValue(
        ApiResult.success({ jsonData: "{}", themeModel: '{"backgroundImage":"b"}' }),
      );

      const result = await runFormStorageGateStrategies(gate, { ...options, withDefinition: true });

      expect(Result.isSuccess(result) && result.value.themeJson).toBe('{"backgroundImage":"b"}');
      expect(Result.isSuccess(result) && result.value.isPublicForm).toBe(isPublicForm);
    });

    it("an access token carries the theme of its submission's definition", async () => {
      mockGetByAccessToken.mockResolvedValue(
        ApiResult.success({
          id: "7",
          isComplete: true,
          formDefinition: { jsonData: "{}", themeModel: '{"backgroundImage":"s"}' },
        }),
      );

      const result = await runFormStorageGateStrategies(
        { formId: "100", token: "access-token", tokenType: "AccessToken" },
        { withDefinition: true },
      );

      expect(Result.isSuccess(result) && result.value.themeJson).toBe('{"backgroundImage":"s"}');
    });

    it("keeps a failed definition read on the access result", async () => {
      mockGetActiveDefinition.mockResolvedValue(
        ApiResult.serverError("API down"),
      );
      mockGetPublicFormAccess.mockResolvedValue(ApiResult.success(viewPolicy));

      const result = await runFormStorageGateStrategies(
        { formId: "100" },
        { hubAccessToken: "hub-jwt", withDefinition: true },
      );

      const definitionJson = Result.isSuccess(result) && result.value.definitionJson;
      expect(definitionJson).toEqual({
        loadError: new Error("Failed to fetch form definition for formId 100"),
      });
      expect(definitionJson).toHaveProperty(
        "loadError.cause",
        expect.objectContaining({ message: "API down" }),
      );
    });

    it("does not load the definition without the flag", async () => {
      mockGetPublicFormAccess.mockResolvedValue(ApiResult.success(viewPolicy));
      mockGetByToken.mockResolvedValue(ApiResult.success({ id: "7" }));

      await runFormStorageGateStrategies({ formId: "100" }, { hubAccessToken: "hub-jwt" });
      await runFormStorageGateStrategies(
        { formId: "100", token: "submission-token", tokenType: "SubmissionToken" },
        {},
      );

      expect(mockGetActiveDefinition).not.toHaveBeenCalled();
    });
  });
});
