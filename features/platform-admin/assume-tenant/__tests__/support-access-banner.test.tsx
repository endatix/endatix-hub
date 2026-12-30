import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Result } from "@/lib/result";
import { SupportAccessBannerView } from "../ui/support-access-banner-view";

const toastError = vi.fn();
let pathname = "/forms";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/components/ui/toast", () => ({
  toast: { error: (...args: unknown[]) => toastError(...args) },
}));

describe("SupportAccessBanner", () => {
  beforeEach(() => {
    pathname = "/forms";
  });

  it("is one line in the Admin area that opens the forms and cannot be closed", () => {
    // Arrange
    pathname = "/platform/tenants";

    // Act
    render(<SupportAccessBannerView tenantName="Acme" exitAction={vi.fn()} />);

    // Assert
    expect(screen.getByText("Support session open: Acme")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Open" }).getAttribute("href"),
    ).toBe("/forms");
    expect(screen.getByRole("button", { name: "End" })).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("keeps the full banner on an address that only starts like the area", () => {
    // Arrange
    pathname = "/platforms";

    // Act
    render(<SupportAccessBannerView exitAction={vi.fn()} />);

    // Assert
    expect(screen.queryByText("Support session open")).toBeNull();
  });

  it("still shows the line after the banner was closed outside the area", () => {
    // Arrange
    const view = <SupportAccessBannerView exitAction={vi.fn()} />;
    const { rerender } = render(view);
    fireEvent.click(
      screen.getByRole("button", { name: /dismiss support access banner/i }),
    );

    // Act
    pathname = "/platform";
    rerender(<SupportAccessBannerView exitAction={vi.fn()} />);

    // Assert
    expect(screen.getByText("Support session open")).toBeTruthy();
  });

  it("shows the tenant name when provided", () => {
    render(
      <SupportAccessBannerView
        tenantName="Acme"
        exitAction={vi.fn().mockResolvedValue(Result.success(true))}
      />,
    );

    expect(screen.getByText("Support access — Acme")).toBeTruthy();
    expect(screen.getByRole("button", { name: /exit tenant/i })).toBeTruthy();
  });

  it("falls back to a generic title without a tenant name", () => {
    render(
      <SupportAccessBannerView
        exitAction={vi.fn().mockResolvedValue(Result.success(true))}
      />,
    );

    expect(screen.getByText("Support access")).toBeTruthy();
  });

  it("hides the banner when dismissed", () => {
    render(
      <SupportAccessBannerView
        tenantName="Acme"
        exitAction={vi.fn().mockResolvedValue(Result.success(true))}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /dismiss support access banner/i }),
    );

    expect(screen.queryByText("Support access — Acme")).toBeNull();
  });

  it("surfaces a failed exit instead of leaving the session assumed silently", async () => {
    render(
      <SupportAccessBannerView
        tenantName="Acme"
        exitAction={vi.fn().mockResolvedValue(Result.error("Failed to exit"))}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /exit tenant/i }));

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Failed to exit"),
    );
    expect(screen.getByText("Support access — Acme")).toBeTruthy();
  });
});
