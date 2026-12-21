import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { recordTermsBannerNotice } from "../../terms.actions";
import { TermsBannerView } from "../terms-banner-view";

const { refreshMock, pathnameMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  pathnameMock: vi.fn(() => "/forms/42"),
}));

vi.mock("../../terms.actions", () => ({
  recordTermsBannerNotice: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
  usePathname: () => pathnameMock(),
  useSearchParams: () => new URLSearchParams("tab=design"),
}));

const noticeMock = vi.mocked(recordTermsBannerNotice);

function renderBanner() {
  return render(
    <TermsBannerView number={3} effectiveAt="2027-02-01T00:00:00Z" />,
  );
}

describe("TermsBannerView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    noticeMock.mockResolvedValue({ stale: false });
  });

  it("tells the admin when the updated Terms take effect", () => {
    renderBanner();

    expect(screen.getByText(/February 1, 2027/)).toBeTruthy();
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
    rerender(<TermsBannerView number={3} effectiveAt="2027-02-01T00:00:00Z" />);

    await waitFor(() => expect(noticeMock).toHaveBeenCalledWith(3));
    expect(noticeMock).toHaveBeenCalledTimes(1);
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("re-reads the standing when the shown version is stale", async () => {
    noticeMock.mockResolvedValue({ stale: true });

    renderBanner();

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
  });

  it("stays out of the review page itself", () => {
    pathnameMock.mockReturnValueOnce("/settings/terms");

    renderBanner();

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("can be dismissed", () => {
    renderBanner();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(
      screen.queryByRole("link", { name: "Review and accept" }),
    ).toBeNull();
  });
});
