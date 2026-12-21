import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { Result } from "@/lib/result";
import { recordTermsBannerNotice } from "../../record-banner-notice.action";
import { TermsBannerView } from "../terms-banner-view";

vi.mock("../../record-banner-notice.action", () => ({
  recordTermsBannerNotice: vi.fn(),
}));
// The Hub mounted under NEXT_PUBLIC_BASE_PATH=/hub.
vi.mock("@/lib/hosting/base-path", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/hosting/base-path")>();
  return {
    ...real,
    withBasePath: (path: string) => real.withBasePath(path, "/hub"),
    withoutBasePath: (path: string) => real.withoutBasePath(path, "/hub"),
  };
});

const noticeMock = vi.mocked(recordTermsBannerNotice);

function renderBanner() {
  return render(
    <TermsBannerView
      number={3}
      effectiveAt="2027-02-01T00:00:00Z"
      tenantId="1"
    />,
  );
}

const banner = () =>
  screen.queryByRole("region", { name: "Updated Terms notice" });

describe("TermsBannerView under a base path", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    noticeMock.mockResolvedValue(Result.success(undefined));
    window.sessionStorage.clear();
  });

  afterEach(() => window.history.pushState({}, "", "/"));

  it("links to the review page inside the base path, returning to the app route", () => {
    window.history.pushState({}, "", "/hub/forms?browse=all");

    renderBanner();

    expect(
      screen
        .getByRole("link", { name: "Review and accept" })
        .getAttribute("href"),
    ).toBe("/hub/settings/terms?returnUrl=%2Fforms%3Fbrowse%3Dall");
  });

  it("stays out of the review page under the base path and records no notice", async () => {
    window.history.pushState({}, "", "/hub/settings/terms");

    renderBanner();

    expect(banner()).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(noticeMock).not.toHaveBeenCalled();
  });

  it("still shows on an app route that merely starts like the base path", async () => {
    window.history.pushState({}, "", "/hubble");

    renderBanner();

    expect(banner()).toBeTruthy();
    await waitFor(() => expect(noticeMock).toHaveBeenCalledWith(3));
  });
});
