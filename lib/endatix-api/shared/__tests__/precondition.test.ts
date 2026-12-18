import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  ApiErrorType,
  ApiResult,
  ERROR_CODE,
  isPreconditionFailed,
  isPreconditionRequired,
} from "../api-result";
import { getErrorMessage } from "../error-codes";
import { mapResponseToApiError } from "../http-error-mapper";
import { ifMatch, preconditionPayload } from "../precondition";

const problem = (status: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: "about:blank",
    title: "Precondition failed",
    status,
    detail: "The document changed since it was read.",
    ...extra,
  });

const map = (response: Response) =>
  mapResponseToApiError<never>(response, { statusCode: response.status });

const stale = (extra: Record<string, unknown>, headers?: HeadersInit) =>
  map(
    new Response(problem(412, extra), {
      status: 412,
      headers: { "content-type": "application/problem+json", ...headers },
    }),
  );

describe("412 Precondition Failed", () => {
  it("keeps the current version, the ETag and the problem's extension members", async () => {
    const result = await stale(
      { version: "7", draft: { name: "Theirs" } },
      { ETag: '"7"' },
    );

    expect(isPreconditionFailed(result)).toBe(true);
    if (result.success) return;
    expect(result.error.type).toBe(ApiErrorType.PreconditionFailed);
    expect(result.error.message).toBe(
      "The document changed since it was read.",
    );
    expect(result.error.details).toMatchObject({
      statusCode: 412,
      version: "7",
      eTag: '"7"',
      payload: { version: "7", draft: { name: "Theirs" } },
    });
  });

  it("drops a version that is not a decimal Version", async () => {
    const result = await stale({ version: "7; drop" });

    if (result.success) throw new Error("expected an error");
    expect(result.error.details?.version).toBeUndefined();
  });

  it.each(['W/"7"', "7", '"7', '"abc"'])(
    "drops an ETag that is not a strong Version tag: %s",
    async (eTag) => {
      const result = await stale({ version: "7" }, { ETag: eTag });

      if (result.success) throw new Error("expected an error");
      expect(result.error.details?.eTag).toBeUndefined();
    },
  );

  it("defaults the error code when the server sends none", async () => {
    const result = await stale({});

    if (result.success) throw new Error("expected an error");
    expect(result.error.errorCode).toBe(ERROR_CODE.PRECONDITION_FAILED);
  });

  it("keeps only extension members of a PascalCase .NET body", async () => {
    const body = JSON.stringify({
      Type: "about:blank",
      Title: "Precondition failed",
      Status: 412,
      Detail: "Changed.",
      TraceId: "t-1",
      version: "7",
    });
    const result = await map(new Response(body, { status: 412 }));

    if (result.success) throw new Error("expected an error");
    expect(result.error.details?.payload).toEqual({ version: "7" });
  });

  it("gives a problem with no extension members no payload", async () => {
    const result = await stale({});

    if (result.success) throw new Error("expected an error");
    expect(result.error.details?.payload).toBeUndefined();
  });

  it("falls back to a default message when the body is empty", async () => {
    const result = await map(new Response(null, { status: 412 }));

    expect(isPreconditionFailed(result)).toBe(true);
    if (result.success) return;
    expect(result.error.message).toBe(
      getErrorMessage(ERROR_CODE.PRECONDITION_FAILED),
    );
    expect(result.error.details?.payload).toBeUndefined();
  });
});

describe("428 Precondition Required", () => {
  it("maps to PreconditionRequired with its default message", async () => {
    const result = await map(new Response(null, { status: 428 }));

    expect(isPreconditionRequired(result)).toBe(true);
    expect(isPreconditionFailed(result)).toBe(false);
    if (result.success) return;
    expect(result.error.type).toBe(ApiErrorType.PreconditionRequired);
    expect(result.error.message).toBe(
      getErrorMessage(ERROR_CODE.PRECONDITION_REQUIRED),
    );
    expect(result.error.errorCode).toBe(ERROR_CODE.PRECONDITION_REQUIRED);
    expect(result.error.details?.statusCode).toBe(428);
  });
});

it("gives other statuses no precondition details", async () => {
  const result = await map(
    new Response(problem(409, { version: "7" }), {
      status: 409,
      headers: { ETag: '"7"' },
    }),
  );

  if (result.success) throw new Error("expected an error");
  expect(result.error.type).toBe(ApiErrorType.ConflictError);
  expect(result.error.details).not.toHaveProperty("version");
  expect(result.error.details).not.toHaveProperty("eTag");
  expect(result.error.details).not.toHaveProperty("payload");
});

describe("preconditionPayload", () => {
  const winner = z.object({ draft: z.object({ name: z.string() }) });

  it("returns the payload the caller's schema accepts", async () => {
    const result = await stale({ version: "7", draft: { name: "Theirs" } });

    expect(preconditionPayload(result, winner)).toEqual({
      draft: { name: "Theirs" },
    });
  });

  it("returns undefined when the schema rejects the payload", async () => {
    const result = await stale({ version: "7", draft: { title: 1 } });

    expect(preconditionPayload(result, winner)).toBeUndefined();
  });

  it("returns undefined for a success or another error", () => {
    expect(preconditionPayload(ApiResult.success(1), winner)).toBeUndefined();
    expect(
      preconditionPayload(ApiResult.conflictError("taken"), winner),
    ).toBeUndefined();
  });
});

describe("ifMatch", () => {
  it.each(["7", '"7"'])('sends %s as the strong tag "7"', (version) => {
    expect(ifMatch(version)).toEqual({ headers: { "If-Match": '"7"' } });
  });

  it.each(['W/"7"', '"7', '7"', "", '""', "7; drop", "-7", "1.5"])(
    "refuses %j, which is neither a version nor its strong tag",
    (version) => {
      expect(() => ifMatch(version)).toThrow(/If-Match/);
    },
  );

  it("sends a stale write's version or ETag back unchanged as the next If-Match", async () => {
    const result = await stale({ version: "8" }, { ETag: '"8"' });
    if (result.success) throw new Error("expected an error");
    const { version, eTag } = result.error.details ?? {};

    expect(ifMatch(version!).headers["If-Match"]).toBe('"8"');
    expect(ifMatch(eTag!).headers["If-Match"]).toBe('"8"');
  });
});
