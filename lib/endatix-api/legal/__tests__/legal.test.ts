import { beforeEach, describe, expect, it, vi } from "vitest";
import { EndatixApi } from "../../endatix-api";
import { ApiResult } from "../../shared/api-result";

const mockFetch = vi.fn();

function noContent() {
  return new Response(null, { status: 204 });
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Legal", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
    process.env.ENDATIX_API_URL = "https://ci.api.endatix.com/api";
    mockFetch.mockReset();
  });

  it("reads the published Terms without signing in", async () => {
    mockFetch.mockResolvedValueOnce(
      json({ kind: "terms", number: 2, markdown: "# Terms" }),
    );

    const result = await new EndatixApi().legal.getPublished("terms");

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain("/api/public/legal/terms");
    expect(init.headers).not.toHaveProperty("Authorization");
    expect(ApiResult.isSuccess(result) && result.data.number).toBe(2);
  });

  it("reads the organization's standing as the caller", async () => {
    mockFetch.mockResolvedValueOnce(json({ pending: "material" }));

    await new EndatixApi("token").legal.getStanding();

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain("/api/legal/standing");
    expect(init.headers.Authorization).toBe("Bearer token");
  });

  it("records a banner notice for the shown version", async () => {
    mockFetch.mockResolvedValueOnce(noContent());

    const result = await new EndatixApi("token").legal.recordBannerNotice(3);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain("/api/legal/notices/banner");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ number: 3 });
    expect(ApiResult.isSuccess(result)).toBe(true);
  });

  it("accepts the shown version with the browser's user agent", async () => {
    mockFetch.mockResolvedValueOnce(noContent());

    await new EndatixApi("token").legal.accept(3, "Browser/1.0");

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toContain("/api/legal/acceptances");
    expect(JSON.parse(init.body)).toEqual({ number: 3 });
    expect(init.headers["User-Agent"]).toBe("Browser/1.0");
  });

  it("answers a stale acceptance as a conflict", async () => {
    mockFetch.mockResolvedValueOnce(
      json(
        { title: "Conflict", status: 409, detail: "No longer current." },
        409,
      ),
    );

    const result = await new EndatixApi("token").legal.accept(3);

    expect(ApiResult.isSuccess(result)).toBe(false);
    expect(!result.success && result.error.details?.statusCode).toBe(409);
  });
});
