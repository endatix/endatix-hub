import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarNavItem } from "@/components/layout-ui/sidebar/sidebar-nav-item";
import { SidebarProvider } from "@/components/ui/sidebar";
import type { INavItem } from "@/types/navigation-models";

const { pathname } = vi.hoisted(() => ({ pathname: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: pathname }));

const configuration: INavItem = {
  key: "configuration",
  title: "Configuration",
  url: "/platform/configuration",
  children: [
    { key: "sign-in", title: "Sign-in", url: "", isSectionHeader: true },
    { key: "auth", title: "Auth", url: "/platform/configuration/auth" },
  ],
};

function renderItem(item: INavItem, isCollapsed = false) {
  render(
    <SidebarProvider>
      <SidebarNavItem item={item} isCollapsed={isCollapsed} />
    </SidebarProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
  pathname.mockReturnValue("/platform/configuration/auth");
});

describe("SidebarNavItem", () => {
  it("opens a parent on a child's page and shows its section headers", () => {
    renderItem(configuration);

    expect(screen.getByText("Sign-in").closest("a")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Auth" }).getAttribute("data-active"),
    ).toBe("true");
  });

  it("is only a link to its own page when the sidebar is collapsed", () => {
    renderItem(configuration, true);

    expect(
      screen.getByRole("link", { name: "Configuration" }).getAttribute("href"),
    ).toBe("/platform/configuration");
    expect(screen.queryByRole("link", { name: "Auth" })).toBeNull();
  });

  it("opens an external address in a new tab", () => {
    renderItem({
      key: "docs",
      title: "Docs",
      url: "https://docs.example.com",
      external: true,
    });

    expect(
      screen.getByRole("link", { name: "Docs" }).getAttribute("target"),
    ).toBe("_blank");
  });
});
