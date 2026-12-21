import { describe, expect, it } from "vitest";
import { ErrorType, Result } from "@/lib/result/result";
import { staleOr, TERMS_STALE_CODE } from "../terms-result";

const support = {
  traceId: "00-abc",
  problemTitle: "Problem",
  problemMediaType: "application/problem+json",
  existingId: "7",
};

describe("staleOr", () => {
  it("marks a 409 stale and keeps the support fields", () => {
    const result = staleOr<void>(
      Result.error("Terms version 3 is no longer current.", "v4", "conflict", {
        ...support,
        statusCode: 409,
      }) as never,
      "fallback",
    );

    expect(result).toMatchObject({
      message: "Terms version 3 is no longer current.",
      details: "v4",
      errorCode: TERMS_STALE_CODE,
      statusCode: 409,
      ...support,
    });
  });

  it("keeps a validation error's explanation", () => {
    const result = staleOr<void>(
      Result.validationError("Number must be positive.", "number", "invalid", {
        ...support,
        statusCode: 400,
      }) as never,
      "fallback",
    );

    expect(result).toMatchObject({
      errorType: ErrorType.ValidationError,
      message: "Number must be positive.",
      details: "number",
      errorCode: "invalid",
      statusCode: 400,
      ...support,
    });
  });

  it("gives an ordinary failure the caller's message and keeps the support fields", () => {
    const result = staleOr<void>(
      Result.error("Forbidden access", undefined, undefined, {
        ...support,
        statusCode: 403,
      }) as never,
      "Only an organization admin can accept the Terms.",
    );

    expect(result).toMatchObject({
      errorType: ErrorType.Error,
      message: "Only an organization admin can accept the Terms.",
      statusCode: 403,
      ...support,
    });
  });
});
