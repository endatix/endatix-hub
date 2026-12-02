import { beforeEach, expect, it, vi } from "vitest";
import { EndatixApi } from "../endatix-api";

const mockFetch = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  process.env.ENDATIX_API_URL = "https://ci.api.endatix.com/api";
  mockFetch.mockReset();
});

it("returns the response's entity tag with the data of a successful read", async () => {
  // Arrange
  const tag = '"6f1c2a9e-0000-4000-8000-000000000001"';
  mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ id: "1" }), {
    status: 200, headers: { "content-type": "application/json", ETag: tag },
  }));

  // Act
  const result = await new EndatixApi().request("/forms/1", { requireAuth: false });

  // Assert
  expect(result).toEqual({ success: true, data: { id: "1" }, eTag: tag });
});

it("leaves the entity tag out when the response has none", async () => {
  // Arrange
  mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ id: "1" }), {
    status: 200, headers: { "content-type": "application/json" },
  }));

  // Act
  const result = await new EndatixApi().request("/forms/1", { requireAuth: false });

  // Assert
  expect(result).toStrictEqual({ success: true, data: { id: "1" } });
});
