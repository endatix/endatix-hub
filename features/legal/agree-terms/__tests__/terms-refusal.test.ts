import { describe, expect, it } from "vitest";
import { Result } from "@/lib/result";
import {
  TERMS_CHANGED,
  TERMS_REQUIRED_MESSAGE,
  termsRefusalMessage,
} from "../terms-refusal";

const conflict = (errorCode?: string) =>
  Result.error("Refused.", undefined, errorCode, { statusCode: 409 });

describe("termsRefusalMessage", () => {
  it("reads a bare 409 as a newer version", () => {
    const error = conflict();

    expect(Result.isError(error) && termsRefusalMessage(error)).toBe(
      TERMS_CHANGED,
    );
  });

  it("asks for agreement when a 409 says it is missing", () => {
    const error = conflict("terms_required");

    expect(Result.isError(error) && termsRefusalMessage(error)).toBe(
      TERMS_REQUIRED_MESSAGE,
    );
  });

  it("leaves other refusals alone", () => {
    const error = Result.validationError("Bad email.", "other");

    expect(Result.isError(error) && termsRefusalMessage(error)).toBeNull();
  });
});
