import type { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import { checkShownResponse } from "@/features/public-form/use-cases/check-shown-response/check-shown-response.use-case";
import { ApiResult, EndatixApi, ERROR_CODE } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { openSubmissionOperation } from "../open-submission-operation";
import { FINISHED_BEFORE_LINK, REPLACED_BY_LINK } from "../replaced-by-link";
import { stateAfterSave } from "../response-end";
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
const TOKEN = "a1b2c3";
const api = {
  create: vi.fn(),
  open: vi.fn(),
  getByToken: vi.fn(),
  getByAccessToken: vi.fn(),
  updateByToken: vi.fn(),
  updateByAccessToken: vi.fn(),
};
/** The form is open. */
const forms = {
  getPublicFormAccess: async (
    ..._call: unknown[]
  ): Promise<ApiResult<object>> => ApiResult.success({}),
};
const refused = ApiResult.validationError(
  "Invalid token",
  ERROR_CODE.SUBMISSION_TOKEN_INVALID,
);
const response = (id: string, more = {}) =>
  ApiResult.success({ id, token: TOKEN, isComplete: false, ...more });

let cookie: string | undefined;
const browser = {
  get: () => (cookie ? { value: cookie } : undefined),
  set: (_name: string, value: string) => {
    cookie = value;
  },
} as unknown as Awaited<ReturnType<typeof cookies>>;
const store = () => new FormTokenCookieStore(browser);
const shown = (submissionId: string, isKept = true) => ({
  submissionId,
  isKept,
});
const save = (on?: ReturnType<typeof shown> | null, data = {}) =>
  submitFormOperation(
    FORM,
    { isComplete: false, ...data },
    store(),
    undefined,
    on,
  );
const check = (on: ReturnType<typeof shown>) =>
  checkShownResponse({ formId: FORM, tokenStore: store(), shown: on });
const codeOf = (result: ApiResult<unknown>) =>
  ApiResult.isError(result) ? result.error.errorCode : undefined;
const holdsNothing = () => {
  cookie = undefined;
};

describe("the response a page shows", () => {
  beforeEach(() => {
    cookie = undefined;
    store().setToken({ formId: FORM, token: TOKEN, submissionId: "1" });
    vi.mocked(EndatixApi).mockImplementation(function () {
      return { submissions: { public: api }, forms } as never;
    });
    api.updateByToken.mockResolvedValue(response("1"));
    api.getByToken.mockResolvedValue(response("1"));
    api.create.mockResolvedValue(response("9"));
    api.open.mockResolvedValue(response("1"));
  });

  it("is saved, and the page learns that the cookie holds it", async () => {
    // Act
    const result = await save(shown("1"));

    // Assert
    expect(result).toMatchObject({ data: { submissionId: "1", isKept: true } });
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  it("is not replaced when the API refuses its save", async () => {
    // Arrange
    api.updateByToken.mockResolvedValue(refused);

    // Act
    const results = [await save(shown("1")), await save(shown("1"))];

    // Assert
    expect(results.map((each) => codeOf(each))).toEqual([
      ERROR_CODE.SUBMISSION_TOKEN_INVALID,
      ERROR_CODE.SUBMISSION_TOKEN_INVALID,
    ]);
    expect(api.create).not.toHaveBeenCalled();
  });

  it("is not replaced when the API refuses its open", async () => {
    // Arrange
    api.open.mockResolvedValue(refused);

    // Act
    const result = await openSubmissionOperation(
      FORM,
      store(),
      undefined,
      shown("1"),
    );

    // Assert
    expect(codeOf(result)).toBe(ERROR_CODE.SUBMISSION_TOKEN_INVALID);
    expect(api.open).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "finished in another tab",
      ERROR_CODE.SUBMISSION_ENDED,
      async () => {
        api.updateByToken.mockResolvedValueOnce(
          response("1", { isComplete: true }),
        );
        await save(shown("1"), { isComplete: true });
      },
    ],
    [
      "finished, and another tab started a new one",
      ERROR_CODE.SUBMISSION_ENDED,
      async () => {
        store().finish(FORM, "1");
        store().setToken({ formId: FORM, token: "d4e5f6", submissionId: "2" });
      },
    ],
    [
      "replaced in another tab",
      ERROR_CODE.SUBMISSION_REPLACED,
      async () => {
        store().setToken({ formId: FORM, token: "d4e5f6", submissionId: "2" });
      },
    ],
    [
      "replaced by a personalized link",
      REPLACED_BY_LINK,
      async () => {
        store().setToken({ formId: FORM, token: "7.1893456000.s.signature" });
      },
    ],
    [
      "finished, and a personalized link was opened since",
      FINISHED_BEFORE_LINK,
      async () => {
        store().finish(FORM, "1");
        store().setToken({ formId: FORM, token: "7.1893456000.s.signature" });
      },
    ],
    [
      "gone with its cookie",
      ERROR_CODE.SUBMISSION_TOKEN_INVALID,
      async () => holdsNothing(),
    ],
  ])("takes no save when it is %s", async (_case, code, arrange) => {
    // Arrange
    await arrange();
    api.updateByToken.mockClear();

    // Act
    const saved = await save(shown("1"));
    const checked = await check(shown("1"));
    const opened = await openSubmissionOperation(
      FORM,
      store(),
      undefined,
      shown("1"),
    );

    // Assert
    expect(codeOf(saved)).toBe(code);
    expect(checked).toEqual(ApiResult.success({ code }));
    expect(codeOf(opened)).toBe(code);
    expect(api.updateByToken).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
  });

  it("still saves in an embed whose browser drops the cookie", async () => {
    // Arrange
    holdsNothing();

    // Act & Assert
    expect(await check(shown("1", false))).toEqual(ApiResult.success({}));
    expect(codeOf(await save(shown("1", false)))).toBeUndefined();
  });

  it("is refused like an expired one when its token was dropped, but not when it was only opened", async () => {
    // Arrange
    for (let n = 1; n <= 40; n++) {
      store().setToken({
        formId: `158667503930913${String(n).padStart(4, "0")}`,
        token: String(n).padStart(64, "f"),
        submissionId: String(n),
      });
    }

    // Act
    const saved = await save(shown("1", true));
    const opened = await save(shown("1", false));

    // Assert
    expect(saved).toMatchObject({
      error: { errorCode: ERROR_CODE.SUBMISSION_TOKEN_INVALID },
    });
    expect(opened).toMatchObject({ data: { submissionId: "9" } });
  });

  it("is saved, not refused, when another form's reply dropped it from the cookie", async () => {
    // Arrange: both opens were sent with the same empty cookie, and the other form's reply came last.
    holdsNothing();
    api.open.mockResolvedValue(response("1"));
    const opened = await openSubmissionOperation(FORM, store());
    holdsNothing();
    store().setToken({ formId: "43", token: "d4e5f6", submissionId: "2" });

    // Act
    if (!("data" in opened)) throw new Error("The open failed.");
    const isKept = stateAfterSave({ formId: "42" }, opened.data).isResponseKept;
    const saved = await save(shown("1", isKept));

    // Assert
    expect(isKept).toBe(false);
    expect(saved).toMatchObject({ data: { submissionId: "9" } });
    expect(store().getSubmissionId("43")).toBe("2");
  });

  it("starts one for a page that shows none, also over an expired one in the cookie", async () => {
    // Arrange
    api.updateByToken.mockResolvedValue(refused);

    // Act
    const result = await save();

    // Assert
    expect(result).toMatchObject({ data: { submissionId: "9" } });
    expect(store().getSubmissionId(FORM)).toBe("9");
  });

  it("is unknown by ID in a cookie from before, and saves", async () => {
    // Arrange
    cookie = JSON.stringify({ [FORM]: TOKEN });

    // Act & Assert
    expect(codeOf(await save(shown("1")))).toBeUndefined();
    expect(store().getSubmissionId(FORM)).toBe("1");
  });
});

describe("the check", () => {
  beforeEach(() => {
    cookie = undefined;
    store().setToken({ formId: FORM, token: TOKEN, submissionId: "1" });
    vi.mocked(EndatixApi).mockImplementation(function () {
      return { submissions: { public: api }, forms } as never;
    });
  });

  it.each([
    ["open", response("1"), undefined],
    ["expired", refused, ERROR_CODE.SUBMISSION_TOKEN_INVALID],
    [
      "completed",
      response("1", { isComplete: true }),
      ERROR_CODE.SUBMISSION_ENDED,
    ],
    [
      "screened out",
      response("1", { collectionStatus: "screened_out" }),
      ERROR_CODE.SUBMISSION_ENDED,
    ],
    ["another response", response("2"), ERROR_CODE.SUBMISSION_REPLACED],
  ])("reads the state and changes nothing: %s", async (_case, read, code) => {
    // Arrange
    api.getByToken.mockResolvedValue(read);
    const before = cookie;

    // Act
    const result = await check(shown("1"));

    // Assert
    expect(result).toEqual(
      ApiResult.success(code ? { code } : { isKept: true }),
    );
    expect(cookie).toBe(before);
    expect(api.create).not.toHaveBeenCalled();
    expect(api.open).not.toHaveBeenCalled();
  });

  it("fails as a failed read, so the page knows nothing new", async () => {
    // Arrange
    api.getByToken.mockResolvedValue(ApiResult.serverError("Busy."));

    // Act & Assert
    expect(ApiResult.isError(await check(shown("1")))).toBe(true);
  });

  describe("opened through a personalized link", () => {
    const LINK_TOKEN = "1.1.s.signature";

    beforeEach(() => {
      store().setToken({ formId: FORM, token: LINK_TOKEN });
      api.getByAccessToken.mockResolvedValue(response("1"));
    });

    it.each([
      ["open", response("1"), { isKept: true }],
      [
        "finished",
        response("1", { isComplete: true }),
        { code: ERROR_CODE.SUBMISSION_ENDED },
      ],
      [
        "behind a link that stopped",
        ApiResult.validationError("Revoked", ERROR_CODE.TOKEN_REVOKED),
        { code: ERROR_CODE.TOKEN_REVOKED },
      ],
    ])("is %s: the check says so", async (_case, read, expected) => {
      // Arrange
      api.getByAccessToken.mockResolvedValue(read);

      // Act & Assert
      expect(await check(shown("1"))).toEqual(ApiResult.success(expected));
      expect(api.getByAccessToken).toHaveBeenCalledWith(FORM, LINK_TOKEN);
      expect(api.getByToken).not.toHaveBeenCalled();
    });

    it.each([
      [
        "response, asking with the link's token",
        ERROR_CODE.SUBMISSION_TOKEN_INVALID,
        { token: LINK_TOKEN, tokenType: "AccessToken" },
      ],
      ["link, asking without its token", ERROR_CODE.TOKEN_EXPIRED, {}],
    ])(
      "says nothing on a closed form about an expired %s",
      async (_case, code, asked) => {
        // Arrange
        api.getByAccessToken.mockResolvedValue(
          ApiResult.validationError("Expired", code),
        );
        const access = vi
          .spyOn(forms, "getPublicFormAccess")
          .mockResolvedValue(
            ApiResult.forbiddenError("Closed", ERROR_CODE.FORM_UNAVAILABLE),
          );

        // Act
        const result = await check(shown("1"));

        // Assert
        expect(result).toEqual(ApiResult.success({}));
        expect(access).toHaveBeenCalledWith(FORM, asked);
      },
    );
  });
});

describe("a page that shows no response", () => {
  const NONE = null;

  beforeEach(() => {
    holdsNothing();
    vi.mocked(EndatixApi).mockImplementation(function () {
      return { submissions: { public: api }, forms } as never;
    });
    api.updateByToken.mockResolvedValue(response("1"));
    api.getByToken.mockResolvedValue(response("1"));
    api.create.mockResolvedValue(response("9"));
  });

  it("starts one with its first save", async () => {
    // Act
    const result = await save(NONE);

    // Assert
    expect(result).toMatchObject({ data: { submissionId: "9" } });
    expect(api.getByToken).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "does not save into the one another tab opened (complete: %s)",
    async (isComplete) => {
      // Arrange
      store().setToken({ formId: FORM, token: TOKEN, submissionId: "1" });

      // Act
      const result = await save(NONE, { isComplete });

      // Assert
      expect(codeOf(result)).toBe(ERROR_CODE.SUBMISSION_REPLACED);
      expect(api.updateByToken).not.toHaveBeenCalled();
      expect(api.create).not.toHaveBeenCalled();
      expect(Result.isSuccess(store().getToken(FORM))).toBe(true);
    },
  );

  it("does not save into the one of a personalized link", async () => {
    // Arrange
    store().setToken({ formId: FORM, token: "1.9999999999.rw.signature" });

    // Act
    const result = await save(NONE);

    // Assert
    expect(codeOf(result)).toBe(REPLACED_BY_LINK);
    expect(api.updateByAccessToken).not.toHaveBeenCalled();
  });

  it("starts one when the kept one can't be continued", async () => {
    // Arrange
    store().setToken({ formId: FORM, token: TOKEN, submissionId: "1" });
    api.getByToken.mockResolvedValue(refused);
    api.updateByToken.mockResolvedValue(refused);

    // Act
    const result = await save(NONE);

    // Assert
    expect(result).toMatchObject({ data: { submissionId: "9" } });
  });

  it.each([
    ["finished", { isComplete: true }],
    ["screened out", { collectionStatus: "screen_out" }],
  ])(
    "starts one when the kept one was %s elsewhere and can still be read",
    async (_end, ended) => {
      // Arrange
      store().setToken({ formId: FORM, token: TOKEN, submissionId: "1" });
      api.getByToken.mockResolvedValue(response("1", ended));

      // Act
      const result = await save(NONE);

      // Assert
      expect(result).toMatchObject({ data: { submissionId: "9" } });
      expect(api.updateByToken).not.toHaveBeenCalled();
    },
  );

  it("saves nothing while the kept one can't be read", async () => {
    // Arrange
    store().setToken({ formId: FORM, token: TOKEN, submissionId: "1" });
    api.getByToken.mockResolvedValue(ApiResult.serverError("Down"));

    // Act
    const result = await save(NONE);

    // Assert
    expect(ApiResult.isError(result)).toBe(true);
    expect(api.updateByToken).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
  });

  it("saves as before for a page from an older Hub version, which names none", async () => {
    // Arrange
    store().setToken({ formId: FORM, token: TOKEN, submissionId: "1" });

    // Act
    const result = await save();

    // Assert
    expect(result).toMatchObject({ data: { submissionId: "1" } });
  });
});
