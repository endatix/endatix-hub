import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { POST } from "../route";

const { session, cookie, mint } = vi.hoisted(() => ({
  session: vi.fn(),
  cookie: vi.fn(),
  mint: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: cookie }) }));
vi.mock("@/auth", () => ({ auth: session }));
vi.mock("@/lib/endatix-api/endatix-api", () => ({
  EndatixApi: class {
    constructor(private readonly token?: string) {}
    forms = {
      createFormAccessToken: (formId: string, body: unknown) =>
        mint(this.token, formId, body),
    };
  },
}));

const formId = "12";
const responseToken = "abc123";
const personalToken = "22.1893456000.s.stamp~sig";
const granted = { token: "form-jwt", expiresAtUtc: "2030-01-01T00:00:00Z" };
const asResponse = { token: responseToken, tokenType: "SubmissionToken" };

function setCookie(token: string) {
  cookie.mockReturnValue({ value: JSON.stringify({ [formId]: token }) });
}

function post(body: object = {}) {
  return POST(
    new Request("https://hub.test", {
      method: "POST",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ formId }) },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  session.mockResolvedValue(null);
  setCookie(responseToken);
  mint.mockResolvedValue(ApiResult.success(granted));
});

describe("POST form access token", () => {
  it.each([
    ["an anonymous respondent", null, undefined],
    ["a signed-in respondent", { accessToken: "session" }, "session"],
  ])("asks with the own response of %s", async (_name, viewer, credential) => {
    // Arrange
    session.mockResolvedValue(viewer);

    // Act
    await post();

    // Assert
    expect(mint).toHaveBeenCalledExactlyOnceWith(credential, formId, asResponse);
  });

  it("names a personalized link's cookie as an access token", async () => {
    // Arrange
    setCookie(personalToken);

    // Act
    await post();

    // Assert
    expect(mint).toHaveBeenCalledExactlyOnceWith(undefined, formId, {
      token: personalToken,
      tokenType: "AccessToken",
    });
  });

  it("keeps a share link's own token over the cookie", async () => {
    // Arrange
    const link = { token: personalToken, tokenType: "AccessToken" };

    // Act
    await post(link);

    // Assert
    expect(mint).toHaveBeenCalledExactlyOnceWith(undefined, formId, link);
  });

  it("asks without a response when the respondent has none", async () => {
    // Arrange
    cookie.mockReturnValue(undefined);

    // Act
    await post();

    // Assert
    expect(mint).toHaveBeenCalledExactlyOnceWith(undefined, formId, {});
  });

  it.each([
    ["invalid", ApiResult.validationError("Invalid token")],
    ["unknown", ApiResult.notFoundError("Not found")],
    ["unauthorized", ApiResult.authError("Expired")],
    ["forbidden", ApiResult.forbiddenError("Refused")],
  ])("falls back to the live version when the response is %s", async (_name, refusal) => {
    // Arrange
    mint.mockResolvedValueOnce(refusal);

    // Act
    const response = await post();

    // Assert
    expect(await response.json()).toEqual(granted);
    expect(mint).toHaveBeenLastCalledWith(undefined, formId, {});
  });

  it("does not ask twice when the API is down or too busy", async () => {
    // Arrange
    mint.mockResolvedValue(ApiResult.rateLimitError("Too many requests", { statusCode: 429 }));

    // Act
    const response = await post();

    // Assert
    expect(response.status).toBe(429);
    expect(mint).toHaveBeenCalledOnce();
  });

  it.each([
    ["granted", ApiResult.success(granted)],
    ["refused", ApiResult.forbiddenError("Refused")],
  ])("never sends the response's token to the browser when %s", async (_name, answer) => {
    // Arrange
    const logged = [vi.spyOn(console, "error"), vi.spyOn(console, "warn")];
    mint.mockResolvedValue(answer);

    // Act
    const response = await post();

    // Assert
    const headers = JSON.stringify([...response.headers]);
    expect(headers + (await response.text())).not.toContain(responseToken);
    expect(JSON.stringify(logged.map((log) => log.mock.calls))).not.toContain(
      responseToken,
    );
  });
});
