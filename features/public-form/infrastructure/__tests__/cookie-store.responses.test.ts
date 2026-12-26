import type { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";
import { beforeEach, describe, expect, it } from "vitest";
import { Result } from "@/lib/result";
import { FormTokenCookieStore } from "../cookie-store";

let cookie: string | undefined;
const store = new FormTokenCookieStore({
  get: () => (cookie ? { value: cookie } : undefined),
  set: (_name: string, value: string) => {
    cookie = value;
  },
} as unknown as ReadonlyRequestCookies);

describe("FormTokenCookieStore: which response a token belongs to", () => {
  beforeEach(() => {
    cookie = undefined;
  });

  it("takes nothing but a text for a token", () => {
    // Arrange
    store.setToken({ formId: "42", token: "a1", submissionId: "1" });

    // Act & Assert
    expect(Result.isError(store.getToken("$"))).toBe(true);
    expect(store.getToken("42")).toEqual(Result.success("a1"));
  });

  it("forgets the response with its token", () => {
    // Arrange
    store.setToken({ formId: "42", token: "a1", submissionId: "1" });

    // Act
    store.deleteToken("42");

    // Assert
    expect(store.getSubmissionId("42")).toBeUndefined();
    expect(cookie).toBe("");
  });

  it("does not keep the earlier response for a token without one", () => {
    // Arrange
    store.setToken({ formId: "42", token: "a1", submissionId: "1" });

    // Act
    store.setToken({ formId: "42", token: "b2" });

    // Assert
    expect(store.getSubmissionId("42")).toBeUndefined();
  });

  it("does not know the response of a token that an older Hub version wrote", () => {
    // Arrange
    store.setToken({ formId: "42", token: "a1", submissionId: "1" });
    cookie = JSON.stringify({ ...JSON.parse(cookie ?? "{}"), "42": "b2" });

    // Act & Assert
    expect(store.getSubmissionId("42")).toBeUndefined();
  });

  it("keeps the other forms' tokens when a response is finished", () => {
    // Arrange
    store.setToken({ formId: "42", token: "a1", submissionId: "1" });
    store.setToken({ formId: "43", token: "b2", submissionId: "2" });

    // Act
    store.finish("42", "1");

    // Assert
    expect(Result.isError(store.getToken("42"))).toBe(true);
    expect(store.getToken("43")).toMatchObject({ value: "b2" });
    expect(store.getSubmissionId("43")).toBe("2");
    expect(store.isFinished("1")).toBe(true);
  });

  it("remembers the last ten finished responses", () => {
    // Act
    for (let id = 1; id <= 12; id++) store.finish("42", String(id));

    // Assert
    expect(store.isFinished("2")).toBe(false);
    expect(store.isFinished("3")).toBe(true);
    expect(store.isFinished("12")).toBe(true);
  });

  it("knows nothing from a cookie it can't read", () => {
    // Arrange
    cookie = "not json";

    // Act & Assert
    expect(store.getSubmissionId("42")).toBeUndefined();
    expect(store.isFinished("1")).toBe(false);
  });
});
