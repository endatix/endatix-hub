import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { anonymousPublicFormStrategy } from "../anonymous-public-form.strategy";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("ENDATIX_BASE_URL", "https://api.test");
  vi.stubEnv("ENDATIX_API_PREFIX", "/api");
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ jsonData: "{}" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("sends no credential on the definition read, even when the route has a Hub session", async () => {
  // Act
  const result = await anonymousPublicFormStrategy({
    gate: { formId: "100" },
    hubAccessToken: "hub-jwt",
    withDefinition: true,
  });

  // Assert
  expect(Result.isSuccess(result)).toBe(true);
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  expect(url).toMatch(/\/forms\/100\/definition$/);
  expect(new Headers(init.headers).get("Authorization")).toBeNull();
});
