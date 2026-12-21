import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Result } from "@/lib/result";
import { recordTermsBannerNotice } from "../../record-banner-notice.action";
import { TermsBannerView } from "../terms-banner-view";

vi.mock("../../record-banner-notice.action", () => ({
  recordTermsBannerNotice: vi.fn(),
}));

const noticeMock = vi.mocked(recordTermsBannerNotice);

function visit(path: string) {
  window.history.pushState({}, "", path);
}

function renderBanner() {
  return render(
    <main>
      <TermsBannerView
        number={3}
        effectiveAt="2027-02-01T00:00:00Z"
        tenantId="1"
      />
    </main>,
  );
}

const banner = () =>
  screen.queryByRole("region", { name: "Updated Terms notice" });

describe("TermsBannerView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    noticeMock.mockResolvedValue(Result.success(undefined));
    window.sessionStorage.clear();
    visit("/forms/42?tab=design");
  });

  afterEach(() => visit("/"));

  it("tells the admin when the updated Terms take effect", () => {
    renderBanner();

    expect(banner()).toBeTruthy();
    expect(screen.getByText(/2027/)).toBeTruthy();
  });

  it("links to the review page and back to the current page", () => {
    renderBanner();

    const link = screen.getByRole("link", { name: "Review and accept" });
    expect(link.getAttribute("href")).toBe(
      "/settings/terms?returnUrl=%2Fforms%2F42%3Ftab%3Ddesign",
    );
  });

  it("records the banner notice once for the shown version", async () => {
    const { rerender } = renderBanner();
    rerender(
      <main>
        <TermsBannerView
          number={3}
          effectiveAt="2027-02-01T00:00:00Z"
          tenantId="1"
        />
      </main>,
    );

    await waitFor(() => expect(noticeMock).toHaveBeenCalledWith(3));
    expect(noticeMock).toHaveBeenCalledTimes(1);
  });

  it.each(["/settings/terms", "/settings/terms/privacy"])(
    "stays out of %s and records no notice there",
    async (path) => {
      visit(path);

      renderBanner();

      expect(banner()).toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(noticeMock).not.toHaveBeenCalled();
    },
  );

  it("shows on a settings page that only starts like the review page", () => {
    visit("/settings/termsheet");

    renderBanner();

    expect(banner()).toBeTruthy();
  });

  it("leaves when a client navigation reaches the review page", async () => {
    renderBanner();

    // Next navigates with pushState alone: no popstate follows.
    await act(async () => {
      window.history.pushState({}, "", "/settings/terms");
      await Promise.resolve();
    });

    expect(banner()).toBeNull();
  });

  it("records the notice once per tenant and version across remounts in a session", async () => {
    const first = renderBanner();
    await waitFor(() => expect(noticeMock).toHaveBeenCalledTimes(1));
    first.unmount();

    renderBanner();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(noticeMock).toHaveBeenCalledTimes(1);

    render(
      <TermsBannerView
        number={3}
        effectiveAt="2027-02-01T00:00:00Z"
        tenantId="2"
      />,
    );
    await waitFor(() => expect(noticeMock).toHaveBeenCalledTimes(2));
  });

  it("can be dismissed, hands focus to the main landmark and records nothing more", async () => {
    const { rerender } = renderBanner();
    await waitFor(() => expect(noticeMock).toHaveBeenCalledTimes(1));

    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss Terms notice" }),
    );
    rerender(
      <main>
        <TermsBannerView
          number={3}
          effectiveAt="2027-02-01T00:00:00Z"
          tenantId="1"
        />
      </main>,
    );

    expect(banner()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(noticeMock).toHaveBeenCalledTimes(1);
  });
});
