import type { Session } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { getAuthDataForCurrentUser } from "@/features/auth/authorization/application/authorization-data.provider";
import { AuthorizationResult } from "@/features/auth/authorization/domain/authorization-result";
import { TelemetryLogger } from "@/features/telemetry";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";
import { Result } from "@/lib/result";
import type { PublicationAttempt } from "../publication";
import {
  checkPublicationAction,
  publishLegalDraftAction,
} from "../publish-draft.action";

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

const attempt: PublicationAttempt = {
  change: "minor",
  version: "4",
  publishedNumber: 1,
  markdown: "# New",
};

const before = {
  kind: "terms",
  version: "4",
  publishedNumber: 1,
  draftMarkdown: "# New",
};
const after = {
  kind: "terms",
  version: "5",
  publishedNumber: 2,
  draftMarkdown: null,
};
const version2 = {
  number: 2,
  change: "minor",
  markdown: "# New",
  publishedByUserId: "7",
  effectiveAt: "2027-01-01T00:00:00Z",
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

const outcome = async (run: ReturnType<typeof publishLegalDraftAction>) => {
  const result = await run;
  return Result.isSuccess(result) ? result.value : result.message;
};

describe("publishing a draft", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ENDATIX_API_URL", "https://ci.api.endatix.com/api");
    fetchMock.mockReset();
    vi.mocked(termsAcceptanceEnabled).mockResolvedValue(true);
    signedIn(true);
  });

  it("publishes the reviewed version and keeps its text to edit", async () => {
    // Arrange
    fetchMock.mockResolvedValueOnce(json(after));

    // Act
    const published = await outcome(publishLegalDraftAction("terms", attempt));

    // Assert
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/legal/documents/terms/versions");
    expect(init.headers["If-Match"]).toBe('"4"');
    expect(published).toEqual({
      status: "published",
      document: { ...after, draftMarkdown: "# New" },
    });
  });

  it("gives the API's reason for a refusal", async () => {
    // Arrange
    fetchMock.mockResolvedValueOnce(
      json({ status: 400, detail: "Replace the placeholder first." }, 400),
    );

    // Act
    const refused = await outcome(publishLegalDraftAction("terms", attempt));

    // Assert
    expect(refused).toMatchObject({ status: "refused" });
    expect(JSON.stringify(refused)).toContain("Replace the placeholder first.");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("finds that a publish whose answer was lost had landed", async () => {
    // Arrange
    fetchMock
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(json(after))
      .mockResolvedValueOnce(json(version2))
      .mockResolvedValueOnce(json(version2));

    // Act
    const published = await outcome(publishLegalDraftAction("terms", attempt));

    // Assert
    expect(published).toMatchObject({ status: "published" });
  });

  it("knows its own publish when the sign-in provider names the admin differently", async () => {
    // Arrange
    vi.mocked(auth).mockResolvedValue({
      user: { id: "google-subject" },
      accessToken: "token",
    } as Session as never);
    fetchMock
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(json(after))
      .mockResolvedValueOnce(json(version2))
      .mockResolvedValueOnce(json(version2));

    // Act
    const published = await outcome(publishLegalDraftAction("terms", attempt));

    // Assert
    expect(published).toMatchObject({ status: "published" });
  });

  it.each([
    ["never reached the API", () => Promise.reject(new TypeError("fetch"))],
    ["failed in the API", () => Promise.resolve(json({ status: 500 }, 500))],
  ])("logs a publish that %s", async (_case, answer) => {
    // Arrange
    const log = vi.spyOn(TelemetryLogger, "error");
    fetchMock.mockImplementationOnce(answer).mockResolvedValue(json(before));

    // Act
    await publishLegalDraftAction("terms", attempt);

    // Assert
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "Publishing a legal document failed.",
      undefined,
      expect.anything(),
      "legal.publish",
    );
  });

  it("says nothing was published when a lost publish did not land", async () => {
    // Arrange
    fetchMock
      .mockResolvedValueOnce(json({ status: 500 }, 500))
      .mockResolvedValueOnce(json(before));

    // Act
    const unconfirmed = await outcome(
      publishLegalDraftAction("terms", attempt),
    );

    // Assert
    expect(unconfirmed).toEqual({ status: "unconfirmed", document: before });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["another admin", { ...version2, publishedByUserId: "8" }],
    ["other text", { ...version2, markdown: "# Theirs" }],
    ["another kind of change", { ...version2, change: "material" }],
  ])("reports a version published by %s", async (_case, winner) => {
    // Arrange
    fetchMock
      .mockResolvedValueOnce(json({ status: 412, title: "Changed" }, 412))
      .mockResolvedValueOnce(json(after))
      .mockResolvedValueOnce(json(winner))
      .mockResolvedValueOnce(json(winner));

    // Act
    const overtaken = await outcome(publishLegalDraftAction("terms", attempt));

    // Assert
    expect(overtaken).toMatchObject({ status: "overtaken", number: 2 });
  });

  it("asks for a new review when the draft moved under the dialog", async () => {
    // Arrange
    const moved = { ...before, version: "6", draftMarkdown: "# Theirs" };
    fetchMock
      .mockResolvedValueOnce(json({ status: 412, title: "Changed" }, 412))
      .mockResolvedValueOnce(json(moved));

    // Act
    const changed = await outcome(publishLegalDraftAction("terms", attempt));

    // Assert
    expect(changed).toEqual({ status: "changed", document: moved });
  });

  it("stays unknown when the document cannot be read back", async () => {
    // Arrange
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    // Act
    const unknown = await outcome(publishLegalDraftAction("terms", attempt));

    // Assert
    expect(unknown).toEqual({ status: "unknown" });
  });

  it("checks an attempt without publishing again", async () => {
    // Arrange
    fetchMock.mockResolvedValueOnce(json(before));

    // Act
    const checked = await outcome(checkPublicationAction("terms", attempt));

    // Assert
    expect(checked).toMatchObject({ status: "unconfirmed" });
    expect(fetchMock.mock.calls[0][1].method).toBe("GET");
  });

  it("reads nothing for an attempt whose version number is not one", async () => {
    // Act
    const checked = await checkPublicationAction("terms", {
      ...attempt,
      publishedNumber: "1/../.." as unknown as number,
    });

    // Assert
    expect(Result.isError(checked)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses anyone but a platform admin before calling the API", async () => {
    // Arrange
    signedIn(false);

    // Act
    const publishing = publishLegalDraftAction("terms", attempt);

    // Assert
    await expect(publishing).rejects.toThrow("REDIRECT:/unauthorized");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("publishes nothing with terms acceptance off", async () => {
    // Arrange
    vi.mocked(termsAcceptanceEnabled).mockResolvedValue(false);

    // Act
    const off = await publishLegalDraftAction("terms", attempt);

    // Assert
    expect(Result.isError(off)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
