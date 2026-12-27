import { submitFormOperation } from "@/features/public-form/application/submit-form-operation";
import { ApiResult, ERROR_CODE } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  create: vi.fn(),
  updateByToken: vi.fn(),
  updateByAccessToken: vi.fn(),
  getPublicFormAccess: vi.fn(),
}));

vi.mock("@/lib/endatix-api", async () => ({
  ...(await vi.importActual("@/lib/endatix-api")),
  EndatixApi: vi.fn().mockImplementation(function () {
    const { getPublicFormAccess, ...saves } = api;
    return { submissions: { public: saves }, forms: { getPublicFormAccess } };
  }),
}));
vi.mock("@/features/analytics/posthog/server/node-client", () => ({
  getPostHog: () => ({ captureException: vi.fn() }),
}));
vi.mock("@/features/auth", () => ({
  getSession: vi.fn().mockResolvedValue({}),
}));

const LINK_TOKEN = "submission-123.1893456000.s.stamp~sig";
const answers = { jsonData: '{"week": "Good"}', isComplete: true };
const tokenStore = {
  getToken: vi.fn(),
  setToken: vi.fn(),
  deleteToken: vi.fn(),
};

describe("submitFormOperation on a form that closed meanwhile", () => {
  beforeEach(() => {
    const notFound = ApiResult.notFoundError("Form not found.");
    api.create.mockResolvedValue(notFound);
    api.updateByToken.mockResolvedValue(notFound);
    api.updateByAccessToken.mockResolvedValue(notFound);
    api.getPublicFormAccess.mockResolvedValue(
      ApiResult.forbiddenError(
        "It is not taking responses at the moment.",
        ERROR_CODE.FORM_UNAVAILABLE,
        { problemTitle: "This survey is closed" },
      ),
    );
  });

  it.each([
    { save: "create", cookie: undefined, asks: {} },
    { save: "updateByToken", cookie: "opaque-token", asks: {} },
    {
      save: "updateByAccessToken",
      cookie: LINK_TOKEN,
      asks: { token: LINK_TOKEN, tokenType: "AccessToken" },
    },
  ] as const)(
    "says that it is closed when $save is refused, and keeps the response's token",
    async ({ save, cookie, asks }) => {
      // Arrange
      tokenStore.getToken.mockReturnValue(
        cookie ? Result.success(cookie) : Result.error("No token"),
      );

      // Act
      const result = await submitFormOperation(
        "form-1",
        answers,
        tokenStore as never,
      );

      // Assert
      expect(api[save]).toHaveBeenCalledOnce();
      expect(api.getPublicFormAccess).toHaveBeenCalledExactlyOnceWith(
        "form-1",
        asks,
      );
      expect(ApiResult.isError(result) && result.error).toMatchObject({
        errorCode: ERROR_CODE.FORM_UNAVAILABLE,
        message:
          "This survey is closed. It is not taking responses at the moment.",
      });
      expect(tokenStore.deleteToken).not.toHaveBeenCalled();
    },
  );
});
