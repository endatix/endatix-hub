import { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";
import type { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

  it.each([
    ["set", () => store.setToken({ formId: "$", token: "b2" })],
    ["deleted", () => store.deleteToken("$")],
    ["finished", () => store.finish("$", "9")],
    ["deleted in a list", () => store.deleteToken(["$"] as never)],
    ["missing", () => store.deleteToken(undefined as never)],
  ])("leaves the cookie as it is when the reserved ID is %s", (_, change) => {
    // Arrange
    store.setToken({ formId: "42", token: "a1", submissionId: "1" });
    store.finish("43", "7");
    const before = cookie;

    // Act
    const result = change();

    // Assert
    expect(Result.isError(result)).toBe(true);
    expect(cookie).toBe(before);
    expect(store.getSubmissionId("42")).toBe("1");
    expect(store.isFinished("7")).toBe(true);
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

  it("reads a cookie with the responses in an unknown form", () => {
    // Arrange
    cookie = JSON.stringify({
      "42": "a1",
      $: { ids: { "42": ["1", "a1"] }, finished: ["7"] },
    });

    // Act & Assert
    expect(store.getToken("42")).toEqual(Result.success("a1"));
    expect(store.getSubmissionId("42")).toBeUndefined();
    expect(store.isFinished("7")).toBe(false);
    expect(
      store.setToken({ formId: "43", token: "b2", submissionId: "2" }),
    ).toEqual(Result.success(void 0));
    expect(store.getSubmissionId("43")).toBe("2");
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

describe("FormTokenCookieStore: a cookie the browser takes", () => {
  const BROWSER_LIMIT = 4096;
  const formId = (n: number) => `158667503930913${String(n).padStart(4, "0")}`;
  const token = (n: number) => String(n).padStart(64, "f");
  let header: string;
  /** Next's own cookies, in a browser that drops a cookie over the limit. */
  const browser = () => {
    const cookies = new ResponseCookies(new Headers());
    return new FormTokenCookieStore({
      get: () => (cookie ? { value: cookie } : undefined),
      set: (...args: Parameters<ResponseCookies["set"]>) => {
        const headers = new Headers();
        new ResponseCookies(headers).set(...args);
        header = headers.get("set-cookie") ?? "";
        if (header.length <= BROWSER_LIMIT) cookie = String(args[1]);
        return cookies;
      },
    } as unknown as ReadonlyRequestCookies);
  };
  const open = (n: number, value = token(n)) =>
    browser().setToken({
      formId: formId(n),
      token: value,
      submissionId: formId(n + 1000),
    });

  beforeEach(() => {
    cookie = undefined;
  });

  it("holds more than 25 forms with the response of each", () => {
    // Act
    for (let n = 1; n <= 28; n++) open(n);

    // Assert
    for (let n = 1; n <= 28; n++) {
      expect(browser().getSubmissionId(formId(n))).toBe(formId(n + 1000));
    }
  });

  it("keeps the newest of 40 unfinished forms, which can be saved and submitted", () => {
    // Act
    for (let n = 1; n <= 40; n++) open(n);

    // Assert
    expect(header.length).toBeLessThan(BROWSER_LIMIT);
    expect(browser().getToken(formId(40))).toEqual(Result.success(token(40)));
    expect(browser().getSubmissionId(formId(40))).toBe(formId(1040));
    expect(Result.isError(browser().getToken(formId(1)))).toBe(true);
    expect(browser().getSubmissionId(formId(1))).toBeUndefined();

    // Act
    browser().finish(formId(40), formId(1040));

    // Assert
    expect(browser().isFinished(formId(1040))).toBe(true);
    expect(Result.isSuccess(browser().getToken(formId(39)))).toBe(true);
  });

  it("drops the form that was saved the longest ago, not the one opened first", () => {
    // Arrange
    for (let n = 1; n <= 25; n++) open(n);
    open(1);

    // Act
    for (let n = 26; n <= 40; n++) open(n);

    // Assert
    expect(Result.isSuccess(browser().getToken(formId(1)))).toBe(true);
    expect(Result.isError(browser().getToken(formId(2)))).toBe(true);
  });

  it("makes room in a cookie that is full of finished responses too", () => {
    // Arrange
    for (let n = 1; n <= 10; n++) browser().finish(formId(n), formId(n));

    // Act
    for (let n = 11; n <= 40; n++) open(n);

    // Assert
    expect(header.length).toBeLessThan(BROWSER_LIMIT);
    expect(browser().getToken(formId(40))).toEqual(Result.success(token(40)));
    expect(browser().isFinished(formId(10))).toBe(true);
  });

  it("trims the cookie in one pass", () => {
    // Arrange
    const small = Array.from({ length: 1400 }, (_, n) => [`a${n}`, "x"]);
    cookie = JSON.stringify(Object.fromEntries(small));
    const written = cookie.length;
    const encode = vi.fn(encodeURIComponent);
    vi.stubGlobal("encodeURIComponent", encode);

    // Act
    open(1);

    // Assert
    const encoded = encode.mock.calls.map(([text]) => String(text).length);
    const total = encoded.reduce((sum, length) => sum + length, 0);
    expect(total).toBeLessThan(3 * written);
    expect(header.length).toBeLessThan(BROWSER_LIMIT);
    expect(header.length).toBeGreaterThan(BROWSER_LIMIT - 100);
    expect(browser().getToken(formId(1))).toEqual(Result.success(token(1)));
    expect(Result.isSuccess(browser().getToken("a1399"))).toBe(true);
    expect(Result.isError(browser().getToken("a0"))).toBe(true);
  });

  it("keeps every form of a cookie that an earlier Hub version wrote", () => {
    // Arrange: that version stored the tokens alone.
    const tokens = Array.from({ length: 22 }, (_, n) => [formId(n), token(n)]);
    cookie = JSON.stringify(Object.fromEntries(tokens));

    // Act
    open(22);

    // Assert
    for (let n = 0; n <= 22; n++) {
      expect(browser().getToken(formId(n))).toEqual(Result.success(token(n)));
    }
  });

  it("never drops the form just saved, also one with a short ID", () => {
    // Arrange
    for (let n = 1; n <= 40; n++) open(n);

    // Act
    browser().setToken({ formId: "7", token: token(7), submissionId: "70" });

    // Assert
    expect(header.length).toBeLessThan(BROWSER_LIMIT);
    expect(browser().getSubmissionId("7")).toBe("70");
    expect(Result.isSuccess(browser().getToken(formId(40)))).toBe(true);
  });

  it("takes nothing but texts and IDs from the cookie", () => {
    // Arrange
    cookie = JSON.stringify({
      a: { toString: 1 },
      b: [["x"]],
      c: "token",
      $: `~${"9".repeat(5000)}*7`,
    });

    // Act
    const saved = open(1);

    // Assert
    expect(saved).toEqual(Result.success(void 0));
    expect(header.length).toBeLessThan(BROWSER_LIMIT);
    expect(Object.keys(JSON.parse(cookie))).toEqual(["c", formId(1), "$"]);
    expect(browser().isFinished("7")).toBe(true);
  });

  it("keeps ten finished responses of a cookie that names more", () => {
    // Arrange
    const finished = Array.from({ length: 600 }, (_, n) => String(n));
    cookie = JSON.stringify({ $: `~${finished.join("*")}` });

    // Act
    for (let n = 1; n <= 20; n++) open(n);

    // Assert
    expect(Result.isSuccess(browser().getToken(formId(1)))).toBe(true);
    expect(browser().isFinished("599")).toBe(true);
    expect(browser().isFinished("589")).toBe(false);
  });
});
