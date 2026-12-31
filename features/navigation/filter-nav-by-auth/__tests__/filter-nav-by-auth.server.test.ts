import { beforeEach, describe, expect, it, vi } from "vitest";
import { Permissions } from "@/features/auth/authorization/domain/permissions";
import { SitemapService } from "@/services/sitemap-service";
import { filterNavByAuth, filterNavByKeys } from "../filter-nav-by-auth";
import { getAuthorizedNavItemKeys } from "../filter-nav-by-auth.server";

const mocks = vi.hoisted(() => ({
  authData: vi.fn(),
  storageStats: vi.fn(),
  reportingExport: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: async () => ({ user: { id: "1" }, accessToken: "token" }),
}));

vi.mock("@/features/auth/authorization", () => ({
  authorization: async () => ({ getAuthorizationData: mocks.authData }),
}));

vi.mock("@/lib/feature-flags/flags", () => ({
  storageStatsFlag: mocks.storageStats,
  reportingExportFlag: mocks.reportingExport,
}));

function signedInWith(permissions: string[], isAdmin = false) {
  mocks.authData.mockResolvedValue({
    success: true,
    data: { roles: [], permissions, isAdmin },
  });
}

/** The Settings pages the left menu shows, or null when Settings is absent. */
async function settingsMenu(): Promise<string[] | null> {
  const keys = await getAuthorizedNavItemKeys();
  const settings = filterNavByKeys(
    SitemapService.getTopLevelSitemap(),
    keys,
  ).find((item) => item.key === "settings");

  return settings
    ? (settings.children ?? [])
        .filter((child) => !child.isSectionHeader)
        .map((child) => child.title)
    : null;
}

describe("Settings in the left menu", () => {
  beforeEach(() => {
    mocks.storageStats.mockResolvedValue(true);
    mocks.reportingExport.mockResolvedValue(true);
  });

  it("lists every page for a tenant admin", async () => {
    // Arrange
    signedInWith([], true);

    // Act
    const pages = await settingsMenu();

    // Assert
    expect(pages).toEqual([
      "General",
      "Overview",
      "Users",
      "Roles",
      "Export formats",
    ]);
  });

  it.each([
    [Permissions.Tenant.ViewUsers, ["Users"]],
    [Permissions.Tenant.ViewRoles, ["Roles"]],
    [Permissions.Tenant.ViewSettings, ["Overview"]],
    [Permissions.Tenant.ManageSettings, ["General", "Export formats"]],
  ])("lists only the pages %s can open", async (permission, expected) => {
    // Arrange
    signedInWith([permission]);

    // Act
    const pages = await settingsMenu();

    // Assert
    expect(pages).toEqual(expected);
  });

  it("asks a permission for every page", () => {
    // Act
    const settings = SitemapService.getTopLevelSitemap().find(
      (item) => item.key === "settings",
    );

    // Assert
    const open = settings?.children?.filter(
      (child) => !child.isSectionHeader && !child.requiredPermission,
    );
    expect(open).toEqual([]);
  });

  it("hides a group that has no page at all", () => {
    // Arrange
    const group = {
      key: "group",
      title: "Group",
      url: "/group",
      hideWhenEmpty: true,
      children: [],
    };

    // Act
    const items = filterNavByAuth([group], null);

    // Assert
    expect(items).toEqual([]);
  });

  it("is absent for someone who can open none of its pages", async () => {
    // Arrange
    signedInWith([Permissions.Access.Hub]);

    // Act
    const pages = await settingsMenu();

    // Assert
    expect(pages).toBeNull();
  });

  it("leaves out pages switched off for the installation", async () => {
    // Arrange
    signedInWith([], true);
    mocks.storageStats.mockResolvedValue(false);
    mocks.reportingExport.mockResolvedValue(false);

    // Act
    const pages = await settingsMenu();

    // Assert
    expect(pages).toEqual(["General", "Users", "Roles"]);
  });

  it("is absent when the only page someone can open is switched off", async () => {
    // Arrange
    signedInWith([Permissions.Tenant.ViewSettings]);
    mocks.storageStats.mockResolvedValue(false);

    // Act
    const pages = await settingsMenu();

    // Assert
    expect(pages).toBeNull();
  });

  it("is absent when what the person may do cannot be read", async () => {
    // Arrange
    mocks.authData.mockResolvedValue({ success: false });

    // Act
    const pages = await settingsMenu();

    // Assert
    expect(pages).toBeNull();
  });

  it("is absent before the server has sent the menu keys", () => {
    // Act
    const items = filterNavByKeys(
      SitemapService.getTopLevelSitemap(),
      undefined,
    );

    // Assert
    expect(items.map((item) => item.key)).not.toContain("settings");
  });
});
