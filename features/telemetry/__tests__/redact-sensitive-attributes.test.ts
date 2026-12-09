import { describe, expect, it } from "vitest";
import {
  REDACTED,
  redactSensitiveAttributes,
  redactSensitiveText,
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
