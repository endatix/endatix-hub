import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { BuiltInBrand } from "@/test/render-with-brand";
import NavUser from "../nav-user";

vi.mock("@/components/controls/theme/theme-switcher", () => ({
  ThemeSwitcher: () => <div role="menuitem">Theme</div>,
}));

vi.mock("@/features/about", () => ({ AboutEndatixDialog: () => null }));

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

async function openAccountMenu(isPlatformAdmin: boolean) {
  render(
    <SidebarProvider>
      <NavUser
        currentUser={{ email: "a@b.test" } as never}
        isPlatformAdmin={isPlatformAdmin}
      />
    </SidebarProvider>,
    { wrapper: BuiltInBrand },
  );
  fireEvent.keyDown(
    screen.getByRole("button", { name: "my-account-dropdown" }),
    { key: "Enter" },
  );
}

describe("account menu", () => {
  it("opens the Admin area for a platform admin", async () => {
    // Act
    await openAccountMenu(true);

    // Assert
    const entry = screen.getByRole("menuitem", { name: "Endatix Admin" });
    expect(entry.getAttribute("href")).toBe("/platform");
  });

  it("lists Security, theme, About, the Admin area and Sign out", async () => {
    // Act
    await openAccountMenu(true);

    // Assert
    const entries = screen
      .getAllByRole("menuitem")
      .map((entry) => entry.textContent);
    expect(entries).toEqual([
      "Security",
      "Theme",
      "About Endatix",
      "Endatix Admin",
      "Sign out",
    ]);
  });

  it("opens the Security page", async () => {
    // Act
    await openAccountMenu(false);

    // Assert
    const entry = screen.getByRole("menuitem", { name: "Security" });
    expect(entry.getAttribute("href")).toBe("/settings/security");
  });

  it("has no Admin entry for anyone else", async () => {
    // Act
    await openAccountMenu(false);

    // Assert
    expect(screen.queryByRole("menuitem", { name: /Admin/ })).toBeNull();
  });
});
