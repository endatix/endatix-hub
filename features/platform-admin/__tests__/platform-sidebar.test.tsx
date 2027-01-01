import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { BuiltInBrand } from "@/test/render-with-brand";
import { PlatformSidebar } from "../ui/platform-sidebar";

vi.mock("next/navigation", () => ({ usePathname: () => "/platform/tenants" }));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
}));

vi.mock("@/components/layout-ui/sidebar/sidebar-account", () => ({
  SidebarAccount: () => null,
}));

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

function renderSidebar(props: React.ComponentProps<typeof PlatformSidebar>) {
  render(
    <SidebarProvider>
      <PlatformSidebar {...props} />
    </SidebarProvider>,
    { wrapper: BuiltInBrand },
  );
}

function linkTargets() {
  return Object.fromEntries(
    screen
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]),
  );
}

describe("PlatformSidebar", () => {
  it("lists every Admin page and the way back", () => {
    // Act
    renderSidebar({
      showSaasPages: true,
      showLegalPages: true,
      backLabel: "Back to Acme",
    });

    // Assert
    expect(linkTargets()).toMatchObject({
      "Back to Acme": "/forms",
      Overview: "/platform",
      Tenants: "/platform/tenants",
      "Sign-up requests": "/platform/signup-requests",
      "Platform admins": "/platform/admins",
      "Terms of Service": "/platform/terms",
      "Privacy notice": "/platform/privacy",
      Auth: "/platform/configuration/auth",
      Email: "/platform/configuration/email",
      Storage: "/platform/configuration/storage",
      Environment: "/platform/configuration/environment",
    });
    expect(screen.getByText("Tenants and access")).toBeDefined();
    expect(screen.getByText("Legal")).toBeDefined();
    expect(screen.getByText("Configuration")).toBeDefined();
    expect(screen.getByText("Platform")).toBeDefined();
  });

  it("marks the current page and no other", () => {
    // Act
    renderSidebar({
      showSaasPages: true,
      showLegalPages: true,
      backLabel: "Back to Acme",
    });

    // Assert
    const marked = screen
      .getAllByRole("link")
      .filter((link) => link.dataset.active === "true");
    expect(marked.map((link) => link.textContent)).toEqual(["Tenants"]);
  });

  it("drops sign-up requests and Legal without the SaaS add-on", () => {
    // Act
    renderSidebar({
      showSaasPages: false,
      showLegalPages: false,
      backLabel: "Back to forms",
    });

    // Assert
    expect(screen.queryByRole("link", { name: "Sign-up requests" })).toBeNull();
    expect(screen.queryByText("Legal")).toBeNull();
  });

  it("drops only Legal with terms acceptance off", () => {
    // Act
    renderSidebar({ showSaasPages: true, showLegalPages: false });

    // Assert
    expect(screen.queryByText("Legal")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Sign-up requests" }),
    ).toBeDefined();
  });

  it("offers no way back while a support session is open", () => {
    // Act
    renderSidebar({ showSaasPages: true, showLegalPages: true });

    // Assert
    expect(screen.queryByText(/^Back to/)).toBeNull();
    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("href") === "/forms"),
    ).toHaveLength(0);
  });
});
