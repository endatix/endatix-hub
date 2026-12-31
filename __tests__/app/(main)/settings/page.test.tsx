import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "@/app/(main)/settings/page";
import { SitemapService } from "@/services/sitemap-service";

const mocks = vi.hoisted(() => ({
  keys: vi.fn(),
  requireHubAccess: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

vi.mock("@/auth", () => ({ auth: async () => null }));

vi.mock("@/features/auth/authorization", () => ({
  authorization: async () => ({ requireHubAccess: mocks.requireHubAccess }),
}));

vi.mock("@/features/navigation/filter-nav-by-auth/server", () => ({
  getAuthorizedNavItemKeys: mocks.keys,
}));

describe("Settings start page", () => {
  beforeEach(() => {
    mocks.requireHubAccess.mockResolvedValue(undefined);
  });

  it("lists the pages the menu lists, and no other", async () => {
    // Arrange
    mocks.keys.mockResolvedValue(["settings", "users"]);

    // Act
    render(await SettingsPage());

    // Assert
    const links = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    expect(links).toEqual(["/settings/organization/users"]);
  });

  it("has a card for every page in the Settings menu", async () => {
    // Arrange
    const pages = SitemapService.getTopLevelSitemap()
      .find((item) => item.key === "settings")!
      .children!.filter((child) => !child.isSectionHeader);
    mocks.keys.mockResolvedValue(pages.map((child) => child.key));

    // Act
    render(await SettingsPage());

    // Assert
    const links = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    expect(links).toEqual(pages.map((child) => child.url));
  });

  it("sends someone who can open none of them to Security", async () => {
    // Arrange
    mocks.keys.mockResolvedValue(["forms"]);

    // Act
    const page = SettingsPage();

    // Assert
    await expect(page).rejects.toThrow("redirect:/settings/security");
  });

  it("checks Hub access before it reads the menu", async () => {
    // Arrange
    mocks.requireHubAccess.mockRejectedValue(new Error("no access"));

    // Act
    const page = SettingsPage();

    // Assert
    await expect(page).rejects.toThrow("no access");
    expect(mocks.keys).not.toHaveBeenCalled();
  });
});
