import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { readTermsBanner } from "../../read-terms-banner.server";
import { TermsBannerSlot } from "../terms-banner-slot";
import { TermsBannerView } from "../terms-banner-view";

vi.mock("../../read-terms-banner.server", () => ({ readTermsBanner: vi.fn() }));
vi.mock("../../record-banner-notice.action", () => ({
  recordTermsBannerNotice: vi.fn(async () => ({ kind: 0, value: undefined })),
}));

const readMock = vi.mocked(readTermsBanner);

type Streamed = ReactElement<{ accessToken: string }> & {
  type: (props: { accessToken: string }) => Promise<ReactElement | null>;
};

/** The slot wraps one async server component in Suspense; resolve it. */
async function streamed(accessToken: string) {
  const slot = TermsBannerSlot({ accessToken }) as ReactElement<{
    children: Streamed;
  }>;
  const inner = slot.props.children;
  return inner.type(inner.props);
}

describe("TermsBannerSlot", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders nothing and reads nothing without a session token", () => {
    expect(TermsBannerSlot({})).toBeNull();
    expect(readMock).not.toHaveBeenCalled();
  });

  it("streams the banner for the version the standing names", async () => {
    readMock.mockResolvedValue({
      number: 3,
      effectiveAt: "2027-02-01T00:00:00Z",
      tenantId: "1",
    });

    const banner = await streamed("token");

    expect(readMock).toHaveBeenCalledWith("token");
    expect(banner?.type).toBe(TermsBannerView);
    expect(banner?.key).toBe("3");
    expect(banner?.props).toEqual({
      number: 3,
      effectiveAt: "2027-02-01T00:00:00Z",
      tenantId: "1",
    });
  });

  it("streams nothing when there is no banner to show", async () => {
    readMock.mockResolvedValue(null);

    expect(await streamed("token")).toBeNull();
  });

  it("keys the banner by version, so dismissing version 3 does not hide version 4", async () => {
    readMock.mockResolvedValueOnce({
      number: 3,
      effectiveAt: "2027-02-01T00:00:00Z",
      tenantId: "1",
    });
    const { rerender } = render(<main>{await streamed("token")}</main>);
    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss Terms notice" }),
    );
    expect(screen.queryByRole("region")).toBeNull();

    readMock.mockResolvedValueOnce({
      number: 4,
      effectiveAt: "2027-03-01T00:00:00Z",
      tenantId: "1",
    });
    rerender(<main>{await streamed("token")}</main>);

    expect(
      screen.getByRole("region", { name: "Updated Terms notice" }),
    ).toBeTruthy();
  });
});
