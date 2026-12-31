import type { Session } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { loadLegalDraft } from "../load-draft.server";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(),
}));

const fetchMock = vi.fn();
const session = { accessToken: "token" } as Session;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const published = {
  kind: "terms",
  version: "5",
  publishedNumber: 2,
  draftMarkdown: null,
};

describe("loadLegalDraft", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ENDATIX_API_URL", "https://ci.api.endatix.com/api");
    fetchMock.mockReset();
  });

  it("starts from the published text when publishing cleared the draft", async () => {
    // Arrange
    fetchMock
      .mockResolvedValueOnce(json(published))
      .mockResolvedValueOnce(json({ number: 2, markdown: "# Published" }));

    // Act
    const result = await loadLegalDraft(session, "terms");

    // Assert
    expect(Result.isSuccess(result) && result.value.draftMarkdown).toBe(
      "# Published",
    );
  });

  it("starts empty before anything was published", async () => {
    // Arrange
    fetchMock.mockResolvedValueOnce(json({ ...published, publishedNumber: 0 }));

    // Act
    const result = await loadLegalDraft(session, "terms");

    // Assert
    expect(Result.isSuccess(result) && result.value.draftMarkdown).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails rather than open an empty editor over published text", async () => {
    // Arrange
    fetchMock
      .mockResolvedValueOnce(json(published))
      .mockResolvedValueOnce(json({ status: 500 }, 500));

    // Act
    const result = await loadLegalDraft(session, "terms");

    // Assert
    expect(Result.isError(result)).toBe(true);
  });
});
