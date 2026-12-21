import { beforeEach, describe, expect, it, vi } from "vitest";
import { refresh } from "next/cache";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result";
import { recordTermsBannerNotice } from "../record-banner-notice.action";

const { noticeMock, gateMock } = vi.hoisted(() => ({
  noticeMock: vi.fn(),
  gateMock: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("../../shared/require-legal-api.server", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../shared/require-legal-api.server")
  >()),
  requireLegalApi: gateMock,
}));

describe("recordTermsBannerNotice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gateMock.mockResolvedValue(
      Result.success({ legal: { recordBannerNotice: noticeMock } }),
    );
  });

  it("records the banner notice for the shown version", async () => {
    noticeMock.mockResolvedValue(ApiResult.success(undefined));

    expect(Result.isSuccess(await recordTermsBannerNotice(3))).toBe(true);
    expect(noticeMock).toHaveBeenCalledWith(3);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("answers stale and refreshes the page when a newer version was published", async () => {
    noticeMock.mockResolvedValue(ApiResult.httpStatusError(409));

    const result = await recordTermsBannerNotice(3);

    expect(Result.isError(result) && result.errorCode).toBe("terms_stale");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("reports any other failure", async () => {
    noticeMock.mockResolvedValue(ApiResult.httpStatusError(500));

    const result = await recordTermsBannerNotice(3);

    expect(Result.isError(result) && result.errorCode).not.toBe("terms_stale");
    expect(Result.isError(result)).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("records nothing with the flags off or an invalid version", async () => {
    gateMock.mockResolvedValueOnce(Result.error("off"));
    await recordTermsBannerNotice(3);
    await recordTermsBannerNotice(0);

    expect(noticeMock).not.toHaveBeenCalled();
  });
});
