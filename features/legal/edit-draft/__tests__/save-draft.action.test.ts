import type { Session } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { getAuthDataForCurrentUser } from "@/features/auth/authorization/application/authorization-data.provider";
import { AuthorizationResult } from "@/features/auth/authorization/domain/authorization-result";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";
import { Result } from "@/lib/result";
import { saveLegalDraftAction } from "../save-draft.action";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock(
  "@/features/auth/authorization/application/authorization-data.provider",
  () => ({ getAuthDataForCurrentUser: vi.fn() }),
);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((href: string) => {
    throw new Error(`REDIRECT:${href}`);
  }),
}));
vi.mock("@/lib/feature-flags/flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/feature-flags/flags")>()),
  termsAcceptanceEnabled: vi.fn(),
}));

const fetchMock = vi.fn();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const stored = {
  kind: "terms",
  version: "5",
  draftMarkdown: "# Terms",
};

function signedIn(isPlatformAdmin: boolean) {
  vi.mocked(auth).mockResolvedValue({
    user: { id: "7" },
    accessToken: "token",
  } as Session as never);
  vi.mocked(getAuthDataForCurrentUser).mockReturnValue(
    vi.fn().mockResolvedValue(
      AuthorizationResult.success({
        userId: "7",
        tenantId: "1",
        roles: isPlatformAdmin ? ["PlatformAdmin"] : ["Admin"],
        permissions: [],
        isAdmin: true,
        cachedAt: "",
        expiresAt: "",
        eTag: "",
      }),
    ),
  );
}

describe("saveLegalDraftAction", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ENDATIX_API_URL", "https://ci.api.endatix.com/api");
    fetchMock.mockReset();
    vi.mocked(termsAcceptanceEnabled).mockResolvedValue(true);
    signedIn(true);
  });

  it("writes the draft over the version the admin read", async () => {
    // Arrange
    fetchMock.mockResolvedValueOnce(json(stored));

    // Act
    const result = await saveLegalDraftAction("terms", "# Terms", "4");

    // Assert
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/legal/documents/terms/draft");
    expect(init.method).toBe("PUT");
    expect(init.headers["If-Match"]).toBe('"4"');
    expect(JSON.parse(init.body)).toEqual({ markdown: "# Terms" });
    expect(Result.isSuccess(result) && result.value).toEqual({
      status: "saved",
      document: stored,
    });
  });

  it("answers a conflict with the draft the other admin saved", async () => {
    // Arrange
    fetchMock
      .mockResolvedValueOnce(
        json({ status: 412, title: "Changed", version: "5" }, 412),
      )
      .mockResolvedValueOnce(json(stored));

    // Act
    const result = await saveLegalDraftAction("terms", "Mine", "4");

    // Assert
    expect(fetchMock.mock.calls[1][0]).toContain(
      "/api/admin/legal/documents/terms",
    );
    expect(Result.isSuccess(result) && result.value).toEqual({
      status: "conflict",
      document: stored,
    });
  });

  it("answers a conflict with the published text when the other admin published", async () => {
    // Arrange
    const published = {
      ...stored,
      draftMarkdown: null,
      publishedNumber: 2,
    };
    fetchMock
      .mockResolvedValueOnce(json({ status: 412, title: "Changed" }, 412))
      .mockResolvedValueOnce(json(published))
      .mockResolvedValueOnce(json({ number: 2, markdown: "# Published" }));

    // Act
    const result = await saveLegalDraftAction("terms", "Mine", "4");

    // Assert
    expect(fetchMock.mock.calls[2][0]).toContain(
      "/api/admin/legal/documents/terms/versions/2",
    );
    expect(Result.isSuccess(result) && result.value.document).toEqual({
      ...published,
      draftMarkdown: "# Published",
    });
  });

  it("returns the API's reason for a refused draft", async () => {
    // Arrange
    fetchMock.mockResolvedValueOnce(
      json(
        { status: 400, fields: { markdown: ["Document text is required."] } },
        400,
      ),
    );

    // Act
    const result = await saveLegalDraftAction("terms", " ", "4");

    // Assert
    expect(Result.isError(result) && result.message).toContain(
      "Document text is required.",
    );
  });

  it("refuses anyone but a platform admin before calling the API", async () => {
    // Arrange
    signedIn(false);

    // Act
    const saving = saveLegalDraftAction("terms", "Mine", "4");

    // Assert
    await expect(saving).rejects.toThrow("REDIRECT:/unauthorized");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("writes nothing with terms acceptance off or an unknown document", async () => {
    // Arrange
    vi.mocked(termsAcceptanceEnabled).mockResolvedValueOnce(false);

    // Act
    const off = await saveLegalDraftAction("terms", "Mine", "4");
    const unknown = await saveLegalDraftAction(
      "../tenants" as "terms",
      "Mine",
      "4",
    );

    // Assert
    expect([off, unknown].map((result) => Result.isError(result))).toEqual([
      true,
      true,
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
