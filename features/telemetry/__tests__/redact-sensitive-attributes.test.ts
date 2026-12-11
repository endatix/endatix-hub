import { describe, expect, it } from "vitest";
import {
  REDACTED,
  redactSensitiveAttributes,
  redactSensitiveText,
  redactSensitiveTextDeep,
} from "../infrastructure/redact-sensitive-attributes";

describe("redactSensitiveAttributes", () => {
  it.each([
    "authorization",
    "Cookie",
    "accessToken",
    "client_secret",
    "password",
    "api-key",
    "x_api_key",
    "connectionString",
    "connection_string",
  ])("redacts %s", (key) => {
    expect(redactSensitiveAttributes({ [key]: "value" })).toEqual({
      [key]: REDACTED,
    });
  });

  it("keeps ordinary attributes and does not mutate the input", () => {
    // Arrange
    const attributes = {
      formId: "form-1",
      "http.status_code": 500,
      token: "t",
    };

    // Act
    const redacted = redactSensitiveAttributes(attributes);

    // Assert
    expect(redacted).toEqual({
      formId: "form-1",
      "http.status_code": 500,
      token: REDACTED,
    });
    expect(attributes.token).toBe("t");
  });

  it.each([true, 0, 3])(
    "keeps the %j diagnostic under a token-like key",
    (value) => {
      // Act & Assert
      expect(redactSensitiveAttributes({ hasToken: value })).toEqual({
        hasToken: value,
      });
    },
  );
});

describe("redactSensitiveText", () => {
  it.each([
    [
      "Failed https://acct.blob.core.windows.net/c/a.png?sv=2024-01-01&se=2026&sig=abc123",
      "Failed https://acct.blob.core.windows.net/c/a.png?sv=2024-01-01&se=2026&sig=[REDACTED]",
    ],
    [
      "https://b.s3.amazonaws.com/a?X-Amz-Credential=AKIA&X-Amz-Signature=deadbeef",
      "https://b.s3.amazonaws.com/a?X-Amz-Credential=[REDACTED]&X-Amz-Signature=[REDACTED]",
    ],
    ["token=abc&tab=1", "token=[REDACTED]&tab=1"],
    [
      "/reset-password?email=a%40b.test&resetCode=abc123",
      "/reset-password?email=a%40b.test&resetCode=[REDACTED]",
    ],
    ["/callback?code=xyz&state=s1", "/callback?code=[REDACTED]&state=s1"],
    ["/forms?tab=token", "/forms?tab=token"],
    [
      "/forms/1/audience/people?page=1&search=ana%40acme.test",
      "/forms/1/audience/people?page=1&search=[REDACTED]",
    ],
    [
      "/forms/1/audience/links/preview?search=ana",
      "/forms/1/audience/links/preview?search=[REDACTED]",
    ],
  ])("redacts %j", (input, expected) => {
    // Act & Assert
    expect(redactSensitiveText(input)).toBe(expected);
  });

  it.each([
    [
      "/forms/f1/submissions/by-access-token/abc.123.sig",
      "/forms/f1/submissions/by-access-token/[REDACTED]",
    ],
    [
      "https://api.example.com/api/forms/f1/submissions/by-token/0a1b2c?x=1",
      "https://api.example.com/api/forms/f1/submissions/by-token/[REDACTED]?x=1",
    ],
    [
      "/forms/f1/audience/links/linksecret/redeem",
      "/forms/f1/audience/links/[REDACTED]/redeem",
    ],
    ["/forms/f1/audience/links/preview", "/forms/f1/audience/links/preview"],
    [
      "/forms/f1/audience/links/linksecret/redeem?x=1",
      "/forms/f1/audience/links/[REDACTED]/redeem?x=1",
    ],
    ["/share/f1/a/linksecret", "/share/f1/a/[REDACTED]"],
    [
      "GET https://hub.example.com/hub/share/f1/a/linksecret?tab=1",
      "GET https://hub.example.com/hub/share/f1/a/[REDACTED]?tab=1",
    ],
    ["/share/[formId]/a/[token]", "/share/[formId]/a/[token]"],
    ["/share/f1", "/share/f1"],
  ])("masks the credential path segment in %j", (input, expected) => {
    // Act & Assert
    expect(redactSensitiveText(input)).toBe(expected);
  });

  it("is safe to apply twice", () => {
    // Arrange
    const once = redactSensitiveText("/a?sig=abc");

    // Act & Assert
    expect(redactSensitiveText(once)).toBe(once);
  });
});

describe("redactSensitiveTextDeep", () => {
  it("gives every repeated reference the same masked copy", () => {
    // Arrange
    const ctx = { path: "/share/f1/a/abc" };
    const cyclic: Record<string, unknown> = { path: "/share/f1/a/abc" };
    cyclic.self = cyclic;

    // Act
    const result = redactSensitiveTextDeep({ a: ctx, b: ctx, cyclic }) as {
      a: { path: string };
      b: { path: string };
      cyclic: { path: string; self: unknown };
    };

    // Assert
    expect(result.a.path).toBe("/share/f1/a/[REDACTED]");
    expect(result.b).toBe(result.a);
    expect(result.a).not.toBe(ctx);
    expect(result.cyclic.self).toBe(result.cyclic);
  });

  it("gives repeated array items the same masked copy", () => {
    // Arrange
    const shared = { path: "/share/f1/a/abc" };

    // Act
    const result = redactSensitiveTextDeep({ items: [shared, shared] });

    // Assert
    expect(result.items[0].path).toBe("/share/f1/a/[REDACTED]");
    expect(result.items[1]).toBe(result.items[0]);
  });

  it("masks a URL as what it serializes to", () => {
    // Act
    const result = redactSensitiveTextDeep({
      url: new URL("https://hub.example.com/share/f1/a/abc?tab=1"),
    });

    // Assert
    expect(result.url).toBe(
      "https://hub.example.com/share/f1/a/[REDACTED]?tab=1",
    );
  });

  it("masks credential-named keys and keeps booleans and numbers", () => {
    // Act
    const result = redactSensitiveTextDeep({
      inviteToken: "abc",
      password: "pw",
      hasToken: true,
      tokenCount: 2,
      nested: { apiKey: "k", name: "ok" },
    });

    // Assert
    expect(result).toEqual({
      inviteToken: REDACTED,
      password: REDACTED,
      hasToken: true,
      tokenCount: 2,
      nested: { apiKey: REDACTED, name: "ok" },
    });
  });

  it("masks strings and keys in nested plain values and leaves the rest", () => {
    // Arrange
    const when = new Date(0);
    const cyclic: Record<string, unknown> = { path: "/share/f1/a/abc" };
    cyclic.self = cyclic;
    const bare = Object.assign(Object.create(null), {
      url: "/forms/1/submissions/by-token/abc",
    });

    // Act
    const result = redactSensitiveTextDeep<Record<string, unknown>>({
      list: ["/forms/1/submissions/by-token/abc"],
      "/forms/1/submissions/by-access-token/abc": 1,
      count: 2,
      when,
      cyclic,
      bare,
    });

    // Assert
    expect(result.list).toEqual(["/forms/1/submissions/by-token/[REDACTED]"]);
    expect(result["/forms/1/submissions/by-access-token/[REDACTED]"]).toBe(1);
    expect(result.count).toBe(2);
    expect(result.when).toBe(when);
    expect((result.cyclic as Record<string, unknown>).path).toBe(
      "/share/f1/a/[REDACTED]",
    );
    expect((result.bare as Record<string, unknown>).url).toBe(
      "/forms/1/submissions/by-token/[REDACTED]",
    );
  });

  it.each([
    [
      '{"u":"/forms/1/submissions/by-token/abc\\"}',
      '{"u":"/forms/1/submissions/by-token/[REDACTED]\\"}',
    ],
    [
      "/Forms/1/Submissions/By-Token/abc",
      "/Forms/1/Submissions/By-Token/[REDACTED]",
    ],
  ])(
    "keeps surrounding punctuation and ignores case in %j",
    (input, expected) => {
      // Act & Assert
      expect(redactSensitiveText(input)).toBe(expected);
    },
  );
});
