import { afterEach, expect, it, vi } from "vitest";
import { EndatixApi } from "../../endatix-api";
import {
  isPreconditionFailed,
  isValidationError,
} from "../../shared/api-result";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("replaces just the PDF section using the exact version the editor read", async () => {
  // Arrange
  const api = new EndatixApi("session", {
    baseUrl: "https://example.test/api",
  });
  const patch = vi
    .spyOn(api, "patch")
    .mockResolvedValue({ success: true, data: {} });
  // Act
  await api.forms.updatePdfSettings("42", {
    version: "9007199254740993",
    pdf: { usesFormTheme: true },
  });
  // Assert
  expect(patch).toHaveBeenCalledWith(
    "/forms/42/settings",
    { pdf: { usesFormTheme: true } },
    {
      headers: { "If-Match": '"9007199254740993"' },
    },
  );
});

/** The API's answer to a write whose If-Match is no longer current. */
function staleResponse(current: string) {
  return new Response(
    JSON.stringify({
      type: "about:blank",
      title: "Precondition failed",
      status: 412,
      detail: "The settings changed since they were read.",
      version: current,
    }),
    {
      status: 412,
      headers: {
        "content-type": "application/problem+json",
        ETag: `"${current}"`,
      },
    },
  );
}

it("returns a stale write as PreconditionFailed with the version that won", async () => {
  // Arrange
  const fetchMock = vi.fn().mockResolvedValue(staleResponse("8"));
  vi.stubGlobal("fetch", fetchMock);
  const api = new EndatixApi("session", {
    baseUrl: "https://example.test/api",
  });

  // Act
  const result = await api.forms.updatePdfSettings("42", {
    version: "7",
    pdf: { usesFormTheme: false },
  });

  // Assert
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  expect(new Headers(init.headers).get("If-Match")).toBe('"7"');
  expect(isPreconditionFailed(result)).toBe(true);
  if (result.success) return;
  expect(result.error.message).toBe(
    "The settings changed since they were read.",
  );
  expect(result.error.details).toMatchObject({
    statusCode: 412,
    version: "8",
    eTag: '"8"',
  });
});

it.each(['W/"7"', "", "abc"])(
  "returns a validation error without calling the API for version %j",
  async (version) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const api = new EndatixApi("session", {
      baseUrl: "https://example.test/api",
    });

    const result = await api.forms.updatePdfSettings("42", {
      version,
      pdf: { usesFormTheme: true },
    });

    expect(isValidationError(result)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  },
);
