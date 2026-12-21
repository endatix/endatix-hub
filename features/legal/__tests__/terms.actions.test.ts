import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { acceptTerms, recordTermsBannerNotice } from "../terms.actions";

const { acceptMock, noticeMock, enabledMock, authMock } = vi.hoisted(() => ({
  acceptMock: vi.fn(),
  noticeMock: vi.fn(),
  enabledMock: vi.fn(),
  authMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((href: string) => {
    throw new Error(`REDIRECT:${href}`);
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": "Browser/1.0" }),
}));
vi.mock("@/auth", () => ({ auth: () => authMock() }));
vi.mock("@/lib/feature-flags/flags", () => ({
  termsAcceptanceEnabled: enabledMock,
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    legal = { accept: acceptMock, recordBannerNotice: noticeMock };
  },
}));

const conflict = () =>
  ApiResult.httpStatusError(409, "Terms version 3 is no longer current.");

describe("acceptTerms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    enabledMock.mockResolvedValue(true);
    authMock.mockResolvedValue({ accessToken: "token" });
  });

  it("records the shown version with the browser's agent and returns to work", async () => {
    acceptMock.mockResolvedValue(ApiResult.success(undefined));

    await expect(
      acceptTerms({ number: 3, returnUrl: "/forms/42?tab=design" }),
    ).rejects.toThrow("REDIRECT:/forms/42?tab=design");
    expect(acceptMock).toHaveBeenCalledWith(3, "Browser/1.0");
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("returns only to a workspace page", async () => {
    acceptMock.mockResolvedValue(ApiResult.success(undefined));

    await expect(
      acceptTerms({ number: 3, returnUrl: "https://outside.example" }),
    ).rejects.toThrow("REDIRECT:/forms");
  });

  it("answers stale when the version is no longer current", async () => {
    acceptMock.mockResolvedValue(conflict());

    await expect(acceptTerms({ number: 3 })).resolves.toEqual({
      status: "stale",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("explains a refusal for a member who cannot accept", async () => {
    acceptMock.mockResolvedValue(ApiResult.httpStatusError(403));

    await expect(acceptTerms({ number: 3 })).resolves.toEqual({
      status: "error",
      message: "Only an organization admin can accept the Terms.",
    });
  });

  it("asks to retry any other failure", async () => {
    acceptMock.mockResolvedValue(ApiResult.httpStatusError(503));

    await expect(acceptTerms({ number: 3 })).resolves.toEqual({
      status: "error",
      message: "Could not record the acceptance. Try again.",
    });
  });

  it("sends a signed-out caller to sign in", async () => {
    authMock.mockResolvedValue(null);

    await expect(acceptTerms({ number: 3 })).rejects.toThrow(
      "REDIRECT:/signin",
    );
    expect(acceptMock).not.toHaveBeenCalled();
  });

  it("records nothing while the flags are off", async () => {
    enabledMock.mockResolvedValue(false);

    await expect(acceptTerms({ number: 3 })).resolves.toMatchObject({
      status: "error",
    });
    expect(acceptMock).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5])("refuses version %s without a call", async (number) => {
    await expect(acceptTerms({ number })).resolves.toMatchObject({
      status: "error",
    });
    expect(acceptMock).not.toHaveBeenCalled();
  });
});

describe("recordTermsBannerNotice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    enabledMock.mockResolvedValue(true);
    authMock.mockResolvedValue({ accessToken: "token" });
  });

  it("records the banner notice for the shown version", async () => {
    noticeMock.mockResolvedValue(ApiResult.success(undefined));

    await expect(recordTermsBannerNotice(3)).resolves.toEqual({ stale: false });
    expect(noticeMock).toHaveBeenCalledWith(3);
  });

  it("answers stale when a newer version was published", async () => {
    noticeMock.mockResolvedValue(conflict());

    await expect(recordTermsBannerNotice(3)).resolves.toEqual({ stale: true });
  });

  it("records nothing for a signed-out caller or with the flags off", async () => {
    authMock.mockResolvedValueOnce(null);
    await recordTermsBannerNotice(3);
    enabledMock.mockResolvedValueOnce(false);
    await recordTermsBannerNotice(3);

    expect(noticeMock).not.toHaveBeenCalled();
  });
});
