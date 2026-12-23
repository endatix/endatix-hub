import { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import { ApiResult, EndatixApi, ERROR_CODE } from "@/lib/endatix-api";
import { openSubmissionOperation } from "../open-submission-operation";
import { submitFormOperation } from "../submit-form-operation";

vi.mock("@/features/auth", () => ({ getSession: vi.fn() }));
vi.mock("@/features/analytics/posthog/server/node-client", () => ({
  getPostHog: () => undefined,
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: vi.fn(),
}));

const FORM = "42";
const OLD = "a1b2c3";
const NEW = "d4e5f6";
const ACCESS_TOKEN = "42.1893456000.s.signature";
const api = {
  create: vi.fn(),
  open: vi.fn(),
  updateByToken: vi.fn(),
  updateByAccessToken: vi.fn(),
};
const ended = ApiResult.validationError(
  "Invalid token",
  ERROR_CODE.SUBMISSION_TOKEN_INVALID,
);
const recreated = ApiResult.success({ id: "2", token: NEW, isComplete: false });

let cookie: string | undefined;
const browser = {
  get: () => (cookie ? { value: cookie } : undefined),
  set: (_name: string, value: string) => {
    cookie = value;
  },
} as unknown as Awaited<ReturnType<typeof cookies>>;
const store = () => new FormTokenCookieStore(browser);
const holds = (token: string) => {
  cookie = JSON.stringify({ [FORM]: token });
};
const heldToken = () => (cookie ? JSON.parse(cookie)[FORM] : undefined);
const answers = { jsonData: '{"who":"Mira"}', isComplete: false };
const save = () => submitFormOperation(FORM, answers, store());

describe("a response that is created again", () => {
  beforeEach(() => {
    vi.mocked(EndatixApi).mockImplementation(function () {
      return { submissions: { public: api } } as never;
    });
    holds(OLD);
    api.updateByToken.mockResolvedValue(ended);
    api.create.mockResolvedValue(recreated);
  });

  it("names the old response, so the new one stays on the version on screen", async () => {
    // Act
    const result = await save();

    // Assert
    expect(api.create).toHaveBeenCalledExactlyOnceWith(FORM, {
      ...answers,
      previousToken: OLD,
    });
    expect(heldToken()).toBe(NEW);
    expect(JSON.stringify(result)).not.toContain(OLD);
    expect(JSON.stringify(result)).not.toContain(NEW);
  });

  it("still names it on the next save when the first one could not be stored", async () => {
    // Arrange
    api.create.mockResolvedValueOnce(ApiResult.serverError("Busy."));

    // Act
    const failed = await save();
    const stored = await save();

    // Assert
    expect(ApiResult.isError(failed)).toBe(true);
    expect(ApiResult.isSuccess(stored)).toBe(true);
    expect(api.create).toHaveBeenLastCalledWith(FORM, {
      ...answers,
      previousToken: OLD,
    });
    expect(heldToken()).toBe(NEW);
  });

  it("names it on completion too, and then forgets both", async () => {
    // Arrange
    const completed = { ...answers, isComplete: true };

    // Act
    await submitFormOperation(FORM, completed, store());

    // Assert
    expect(api.create).toHaveBeenCalledExactlyOnceWith(FORM, {
      ...completed,
      previousToken: OLD,
    });
    expect(heldToken()).toBeUndefined();
  });

  it("passes on a refusal as the API said it", async () => {
    // Arrange
    const refusal = ApiResult.validationError(
      "You have already responded.",
      "already_responded",
    );
    api.create.mockResolvedValue(refusal);

    // Act & Assert
    expect(await save()).toEqual(refusal);
  });

  it("never sends a personal link's token as the old one", async () => {
    // Arrange
    holds(ACCESS_TOKEN);
    api.updateByAccessToken.mockResolvedValue(ended);

    // Act
    await save();

    // Assert
    expect(api.create).toHaveBeenCalledExactlyOnceWith(FORM, answers);
  });

  it("names nothing for a first response", async () => {
    // Arrange
    cookie = undefined;

    // Act
    await save();

    // Assert
    expect(api.create).toHaveBeenCalledExactlyOnceWith(FORM, answers);
  });

  it("starts on the live version when the page was loaded again, since it shows that one", async () => {
    // Arrange
    api.open.mockResolvedValueOnce(ended).mockResolvedValueOnce(recreated);
    api.updateByToken.mockResolvedValue(ApiResult.success({ id: "2" }));

    // Act
    await openSubmissionOperation(FORM, store());
    await save();

    // Assert
    expect(api.open).toHaveBeenLastCalledWith(FORM, {});
    expect(api.updateByToken).toHaveBeenCalledExactlyOnceWith(
      FORM,
      NEW,
      answers,
    );
    expect(api.create).not.toHaveBeenCalled();
  });
});
