import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NavSlot from "@/app/(main)/@nav/platform/page";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  keys: vi.fn(),
  multiTenancy: vi.fn(),
  saas: vi.fn(),
  terms: vi.fn(),
  settings: vi.fn(),
  assumed: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));

vi.mock("@/features/navigation/filter-nav-by-auth/server", () => ({
  getAuthorizedNavItemKeys: mocks.keys,
}));

vi.mock("@/lib/feature-flags/flags", () => ({
  tenantManagementFlag: mocks.multiTenancy,
  saasManagementFlag: mocks.saas,
  termsAcceptanceEnabled: mocks.terms,
}));

vi.mock("@/lib/endatix-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    tenant = { getSettings: mocks.settings };
  },
}));

vi.mock("@/features/platform-admin/assume-tenant/read-assume-session", () => ({
  readAssumeSession: mocks.assumed,
}));

vi.mock("@/features/platform-admin/ui/platform-sidebar", () => ({
  PlatformSidebar: () => null,
}));

vi.mock("@/components/layout-ui/sidebar/sidebar-nav", () => ({
  default: () => null,
}));

type AsyncSlot = ReactElement<Record<string, unknown>> & {
  type: (props: Record<string, unknown>) => Promise<ReactElement>;
};

async function sidebarProps() {
  // The route renders the slot, and the slot renders the menu.
  const slot = (await NavSlot()) as AsyncSlot;
  const menu = (await slot.type(slot.props)) as ReactElement<
    Record<string, unknown>
  >;
  return menu.props;
}

describe("Admin area menu slot", () => {
  beforeEach(() => {
    mocks.auth.mockResolvedValue({ accessToken: "token" });
    mocks.keys.mockResolvedValue(["forms", "platformAdmin"]);
    mocks.multiTenancy.mockResolvedValue(true);
    mocks.saas.mockResolvedValue(true);
    mocks.terms.mockResolvedValue(true);
    mocks.settings.mockResolvedValue({ success: true, data: { name: "Acme" } });
    mocks.assumed.mockReturnValue(null);
  });

  it("names the organization on the way back", async () => {
    // Act
    const props = await sidebarProps();

    // Assert
    expect(props).toEqual({
      showSaasPages: true,
      showLegalPages: true,
      backLabel: "Back to Acme",
    });
  });

  it("drops Legal, not the SaaS pages, with terms acceptance off", async () => {
    // Arrange
    mocks.terms.mockResolvedValue(false);

    // Act
    const props = await sidebarProps();

    // Assert
    expect(props).toMatchObject({
      showSaasPages: true,
      showLegalPages: false,
    });
  });

  it("goes back to forms without multi-tenancy", async () => {
    // Arrange
    mocks.multiTenancy.mockResolvedValue(false);

    // Act
    const props = await sidebarProps();

    // Assert
    expect(props.backLabel).toBe("Back to forms");
  });

  it("has no way back during a support session", async () => {
    // Arrange
    mocks.assumed.mockReturnValue({ tenantId: "9" });

    // Act
    const props = await sidebarProps();

    // Assert
    expect(props.backLabel).toBeUndefined();
  });

  it("keeps the normal menu for anyone else", async () => {
    // Arrange
    mocks.keys.mockResolvedValue(["forms"]);

    // Act
    const props = await sidebarProps();

    // Assert
    expect(props).toEqual({ initialNavItemKeys: ["forms"] });
  });

  it("says Back to forms when the organization cannot be read", async () => {
    // Arrange
    mocks.settings.mockResolvedValue({
      success: false,
      error: { type: "server_error", message: "boom" },
    });

    // Act
    const props = await sidebarProps();

    // Assert
    expect(props.backLabel).toBe("Back to forms");
  });
});
