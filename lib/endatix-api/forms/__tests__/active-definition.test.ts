import { afterEach, describe, expect, it, vi } from "vitest";
import { EndatixApi } from "../../endatix-api";
import { ApiResult } from "../../shared/api-result";

const baseUrl = "https://example.test/api";
const definition = { id: "5", formId: "42", jsonData: "{}" };

function stubFetch() {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(definition), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function sentAuthorization(fetchMock: ReturnType<typeof stubFetch>) {
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return new Headers(init.headers).get("Authorization");
}

describe("forms.getActiveDefinition", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads GET /forms/{id}/definition with the token the client was built with", async () => {
    // Arrange
    const fetchMock = stubFetch();
    const api = new EndatixApi("route-jwt", { baseUrl });

    // Act
    const result = await api.forms.getActiveDefinition("42");

    // Assert
    expect(fetchMock.mock.calls[0][0]).toBe(`${baseUrl}/forms/42/definition`);
    expect(sentAuthorization(fetchMock)).toBe("Bearer route-jwt");
    expect(result).toEqual(ApiResult.success(definition));
  });

  it("reads without a credential when the client has none", async () => {
    // Arrange
    const fetchMock = stubFetch();
    const api = new EndatixApi(undefined, { baseUrl });

    // Act
    const result = await api.forms.getActiveDefinition("42");

    // Assert
    expect(sentAuthorization(fetchMock)).toBeNull();
    expect(ApiResult.isSuccess(result)).toBe(true);
  });

  it("rejects an invalid form id without a request", async () => {
    // Arrange
    const fetchMock = stubFetch();
    const api = new EndatixApi("route-jwt", { baseUrl });

    // Act
    const result = await api.forms.getActiveDefinition("not-an-id");

    // Assert
    expect(ApiResult.isError(result)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
