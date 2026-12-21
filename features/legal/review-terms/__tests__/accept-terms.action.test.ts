import { beforeEach, describe, expect, it, vi } from "vitest";
import { refresh, revalidatePath } from "next/cache";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { acceptTerms } from "../accept-terms.action";

const { acceptMock, gateMock } = vi.hoisted(() => ({
  acceptMock: vi.fn(),
  gateMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((href: string) => {
    throw new Error(`REDIRECT:${href}`);
  }),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": "Browser/1.0" }),
}));
vi.mock("../../shared/require-legal-api.server", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../shared/require-legal-api.server")
  >()),
  requireLegalApi: gateMock,
}));

describe("acceptTerms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gateMock.mockResolvedValue(
      Result.success({ legal: { accept: acceptMock } }),
    );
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

  it("answers stale and refreshes the page when the version is no longer current", async () => {
    acceptMock.mockResolvedValue(
      ApiResult.httpStatusError(409, "Terms version 3 is no longer current."),
    );

    const result = await acceptTerms({ number: 3 });

    expect(Result.isError(result) && result.errorCode).toBe("terms_stale");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("explains a refusal for a member who cannot accept", async () => {
    acceptMock.mockResolvedValue(ApiResult.httpStatusError(403));

    const result = await acceptTerms({ number: 3 });

    expect(Result.isError(result) && result.message).toBe(
      "Only an organization admin can accept the Terms.",
    );
  });

  it("asks to retry any other failure", async () => {
    acceptMock.mockResolvedValue(ApiResult.httpStatusError(503));

    const result = await acceptTerms({ number: 3 });

    expect(Result.isError(result) && result.message).toBe(
      "Could not record the acceptance. Try again.",
    );
  });

  it("records nothing while the flags are off", async () => {
    gateMock.mockResolvedValue(
      Result.error("Terms acceptance is not enabled for this environment."),
    );

    const result = await acceptTerms({ number: 3 });

    expect(Result.isError(result) && result.message).toBe(
      "Terms acceptance is not enabled for this environment.",
    );
    expect(acceptMock).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5])("refuses version %s without a call", async (number) => {
    expect(Result.isError(await acceptTerms({ number }))).toBe(true);
    expect(acceptMock).not.toHaveBeenCalled();
  });
});
