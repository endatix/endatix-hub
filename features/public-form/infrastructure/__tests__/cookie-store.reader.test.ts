import type { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";
import { beforeEach, describe, expect, it } from "vitest";
import { Result } from "@/lib/result";
import { FormTokenCookieStore, type CookieReader } from "../cookie-store";

const FORM = "42";
const ADA = "a1a1a1a1";
const BO = "b2b2b2b2";
const PERSONAL_LINK = "1.9999999999.rw.signature";

let cookie: string | undefined;
const as = (reader?: CookieReader) =>
  new FormTokenCookieStore(
    {
      get: () => (cookie ? { value: cookie } : undefined),
      set: (_name: string, value: string) => {
        cookie = value;
      },
    } as unknown as ReadonlyRequestCookies,
    undefined,
    reader,
  );
const save = (reader: CookieReader, token = "token-1", submissionId = "1") =>
  as(reader).setToken({ formId: FORM, token, submissionId });
const canContinue = (reader: CookieReader) =>
  Result.isSuccess(as(reader).getToken(FORM));

describe("FormTokenCookieStore: who continues a response", () => {
  beforeEach(() => {
    cookie = undefined;
  });

  it("gives a signed-in person's response back to that person only", () => {
    // Arrange
    save({ person: ADA });

    // Act & Assert
    expect(canContinue({ person: ADA })).toBe(true);
    expect(canContinue({ person: BO })).toBe(false);
    expect(canContinue({})).toBe(false);
    expect(as({ person: BO }).getSubmissionId(FORM)).toBeUndefined();
  });

  it("lets a visitor who never signed in continue after a reload", () => {
    // Arrange
    save({});

    // Act & Assert
    expect(canContinue({})).toBe(true);
  });

  it("gives a visitor's response to the person who signs in and saves it", () => {
    // Arrange
    save({});
    expect(canContinue({ person: ADA })).toBe(true);

    // Act
    save({ person: ADA }, "token-2");

    // Assert
    expect(canContinue({ person: ADA })).toBe(true);
    expect(canContinue({})).toBe(false);
  });

  it("keeps saving the response on screen when the sign-in ran out", () => {
    // Arrange
    save({ person: ADA });

    // Act & Assert
    expect(canContinue({ shownId: "1" })).toBe(true);
    expect(canContinue({ shownId: "2" })).toBe(false);
    expect(canContinue({ person: BO, shownId: "1" })).toBe(false);
  });

  it("stays with its person after a save without a sign-in", () => {
    // Arrange
    save({ person: ADA });

    // Act
    save({ shownId: "1" }, "token-2");

    // Assert
    expect(canContinue({})).toBe(false);
    expect(canContinue({ person: ADA })).toBe(true);
  });

  it("starts a new response without the earlier person", () => {
    // Arrange
    save({ person: ADA });

    // Act
    save({}, "token-2", "2");

    // Assert
    expect(canContinue({})).toBe(true);
  });

  it("leaves a personalized link to whoever opened it", () => {
    // Arrange
    save({ person: ADA }, PERSONAL_LINK);

    // Act & Assert
    expect(as({}).getAccessToken(FORM)).toBe(PERSONAL_LINK);
  });

  it("continues a response that an older Hub version kept", () => {
    // Arrange
    cookie = JSON.stringify({ [FORM]: "token-1" });

    // Act & Assert
    expect(canContinue({})).toBe(true);
    expect(canContinue({ person: ADA })).toBe(true);
  });

  it("keeps the person of every form", () => {
    // Arrange
    save({ person: ADA });

    // Act
    as({ person: BO }).setToken({
      formId: "43",
      token: "token-2",
      submissionId: "2",
    });

    // Assert
    expect(canContinue({ person: ADA })).toBe(true);
    expect(canContinue({ person: BO })).toBe(false);
    expect(as({ person: BO }).getToken("43")).toEqual(
      Result.success("token-2"),
    );
  });

  it("closes a response at sign-out, also for the page that shows it, until its person signs in again", () => {
    // Arrange
    save({ person: ADA });

    // Act
    as().signOut();
    as().signOut();

    // Assert
    expect(canContinue({ shownId: "1" })).toBe(false);
    expect(canContinue({ person: BO, shownId: "1" })).toBe(false);
    expect(canContinue({ person: ADA })).toBe(true);

    // Act
    save({ person: ADA }, "token-2");

    // Assert
    expect(canContinue({ shownId: "1" })).toBe(true);
  });

  it("leaves a visitor's response alone at sign-out", () => {
    // Arrange
    save({});

    // Act
    as().signOut();

    // Assert
    expect(canContinue({})).toBe(true);
  });
});
