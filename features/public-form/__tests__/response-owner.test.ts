import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { resolveStorageGateInput } from "@/features/form-access/parse/resolve-gate-from-request";
import { ApiResult, EndatixApi, ERROR_CODE } from "@/lib/endatix-api";
import {
  respondentTokenStore,
  signOutRespondent,
} from "../infrastructure/respondent-token-store.server";
import { checkShownResponseHandlers } from "../use-cases/check-shown-response/check-shown-response.handler";
import { openPublicFormHandlers } from "../use-cases/open-public-form/open-public-form.handler";
import { submitPublicFormHandlers } from "../use-cases/submit-public-form/submit-public-form.handler";

/** Every request goes on with the response of the person who sends it. */

let cookie: string | undefined;

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth", () => ({ getSession: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (cookie ? { value: cookie } : undefined),
    set: (_name: string, value: string) => {
      cookie = value;
    },
  }),
}));
vi.mock("@/features/analytics/posthog/server/node-client", () => ({
  getPostHog: () => undefined,
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: vi.fn(),
}));

const FORM = "42";
const HERS = "1001";
const TOKEN = "token-of-ada";
const URL = `http://hub/api/public/v0/forms/${FORM}/submissions`;
const context = { params: Promise.resolve({ formId: FORM }) };
const api = {
  create: vi.fn(),
  open: vi.fn(),
  getByToken: vi.fn(),
  updateByToken: vi.fn(),
};
const getPublicFormAccess = vi.fn();
const shown = { submissionId: HERS, isKept: true };

const signedInAs = (id?: string) =>
  vi
    .mocked(auth)
    .mockResolvedValue(
      (id ? { provider: "endatix", user: { id } } : null) as never,
    );
const post = (body: object) =>
  new Request(URL, { method: "POST", body: JSON.stringify(body) });
const save = async (more = {}) =>
  submitPublicFormHandlers.POST(
    post({ submissionData: { jsonData: "{}" }, ...more }),
    context,
  );
const open = async (more = {}) =>
  openPublicFormHandlers.POST(post(more), context);
const check = async () =>
  checkShownResponseHandlers.GET(
    new Request(`${URL}/state?submissionId=${HERS}&isKept=true`),
    context,
  );

describe("the response that a request goes on with", () => {
  beforeEach(async () => {
    cookie = undefined;
    const response = (id: string, token: string) =>
      ApiResult.success({ id, token, isComplete: false });
    vi.mocked(EndatixApi).mockImplementation(function () {
      return {
        submissions: { public: api },
        forms: { getPublicFormAccess },
      } as never;
    });
    api.create.mockResolvedValue(response("2002", "new-token"));
    api.open.mockImplementation(async (_form, { submissionToken }) =>
      submissionToken === TOKEN
        ? response(HERS, TOKEN)
        : response("2002", "new-token"),
    );
    api.getByToken.mockResolvedValue(response(HERS, TOKEN));
    api.updateByToken.mockResolvedValue(response(HERS, TOKEN));
    getPublicFormAccess.mockResolvedValue(ApiResult.success({}));

    signedInAs("ada");
    const store = await respondentTokenStore(FORM);
    store.setToken({ formId: FORM, token: TOKEN, submissionId: HERS });
  });

  it.each([
    ["the API says that it expired", () => {}],
    ["the browser no longer has it", () => (cookie = undefined)],
  ])(
    "is not called expired on a closed form when %s",
    async (_name, expire) => {
      // Arrange
      const expired = ApiResult.validationError(
        "Expired",
        ERROR_CODE.SUBMISSION_TOKEN_INVALID,
      );
      api.getByToken.mockResolvedValue(expired);
      api.updateByToken.mockResolvedValue(expired);
      expire();
      const whileOpen = await (await check()).json();
      getPublicFormAccess.mockResolvedValue(
        ApiResult.forbiddenError("Closed", ERROR_CODE.FORM_UNAVAILABLE),
      );

      // Act
      const checked = await (await check()).json();
      const saved = await (await save({ shown })).json();

      // Assert
      expect(whileOpen).toEqual({ code: ERROR_CODE.SUBMISSION_TOKEN_INVALID });
      expect(checked).toEqual({});
      expect(saved.errorCode).toBe(ERROR_CODE.FORM_UNAVAILABLE);
      expect(api.create).not.toHaveBeenCalled();
    },
  );

  it("is the one that the person saved", async () => {
    // Act
    const opened = await (await open()).json();
    const saved = await (await save({ shown })).json();
    const gate = await resolveStorageGateInput({ formId: FORM });

    // Assert
    expect(opened.submissionId).toBe(HERS);
    expect(saved.submissionId).toBe(HERS);
    expect(gate.token).toBe(TOKEN);
  });

  it.each([
    ["another person", "bo"],
    ["a visitor", undefined],
  ])("is a new one for %s who opens the form", async (_who, id) => {
    // Arrange
    signedInAs(id);

    // Act
    const opened = await (await open()).json();

    // Assert
    expect(opened.submissionId).toBe("2002");
    expect(api.open).toHaveBeenCalledExactlyOnceWith(FORM, {});
  });

  it.each([
    ["another person", "bo"],
    ["a visitor", undefined],
  ])("is a new one for the first save of %s", async (_who, id) => {
    // Arrange
    signedInAs(id);

    // Act
    const saved = await (await save({ shown: null })).json();

    // Assert
    expect(saved.submissionId).toBe("2002");
    expect(api.updateByToken).not.toHaveBeenCalled();
  });

  it("needs the sign-in of the person who saved it when another one is signed in", async () => {
    // Arrange
    signedInAs("bo");

    // Act
    const saved = await (await save({ shown })).json();
    const checked = await (await check()).json();
    const gate = await resolveStorageGateInput({
      formId: FORM,
      submissionId: HERS,
    });

    // Assert
    expect(saved.errorCode).toBe(ERROR_CODE.SUBMISSION_SIGN_IN_REQUIRED);
    expect(checked).toEqual({
      code: ERROR_CODE.SUBMISSION_SIGN_IN_REQUIRED,
    });
    expect(gate.token).toBeUndefined();
    expect(api.updateByToken).not.toHaveBeenCalled();
  });

  it("needs their sign-in again after a sign-out, and then goes on", async () => {
    // Arrange
    await signOutRespondent();
    signedInAs(undefined);

    // Act
    const saved = await (await save({ shown })).json();
    const checked = await (await check()).json();
    const gate = await resolveStorageGateInput({
      formId: FORM,
      submissionId: HERS,
    });
    signedInAs("ada");
    const opened = await (await open()).json();

    // Assert
    expect(saved.errorCode).toBe(ERROR_CODE.SUBMISSION_SIGN_IN_REQUIRED);
    expect(checked.code).toBe(ERROR_CODE.SUBMISSION_SIGN_IN_REQUIRED);
    expect(gate.token).toBeUndefined();
    expect(api.updateByToken).not.toHaveBeenCalled();
    expect(opened.submissionId).toBe(HERS);
  });

  it("is gone, not waiting for a sign-in, for a page whose response was replaced by another person's", async () => {
    // Arrange
    signedInAs(undefined);
    const earlier = { submissionId: "1000", isKept: true };

    // Act
    const saved = await (await save({ shown: earlier })).json();

    // Assert
    expect(saved.errorCode).toBe(ERROR_CODE.SUBMISSION_TOKEN_INVALID);
  });

  it("stays the same for an open page when the sign-in runs out", async () => {
    // Arrange
    signedInAs(undefined);

    // Act
    const checked = await check();
    const saved = await (await save({ shown })).json();
    const gate = await resolveStorageGateInput({
      formId: FORM,
      submissionId: HERS,
    });

    // Assert
    expect(checked.status).toBe(200);
    expect(saved.submissionId).toBe(HERS);
    expect(gate.token).toBe(TOKEN);
  });
});
