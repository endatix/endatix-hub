import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { authorization } from "@/features/auth/authorization";
import { ApiResult } from "@/lib/endatix-api";
import OrganizationFormsSettingsPage from "@/app/(main)/settings/organization/forms/page";

const getSettings = vi.hoisted(() => vi.fn());
vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ accessToken: "t" })) }));
vi.mock("@/features/auth", () => ({ SIGNIN_PATH: "/signin" }));
vi.mock("@/features/auth/authorization", () => ({
  authorization: vi.fn(),
  Permissions: { Tenant: { ManageSettings: "tenant.settings.manage" } },
}));
vi.mock("@/lib/endatix-api", async (original) => ({
  ...(await original<typeof import("@/lib/endatix-api")>()),
  EndatixApi: class {
    tenant = { getSettings };
  },
}));
vi.mock("@/features/settings/ui/organization-forms-settings-form", () => ({
  OrganizationFormsSettingsForm: () => <p>Form settings</p>,
}));
vi.mock("@/features/settings/ui/organization-name-form", () => ({
  OrganizationNameForm: ({ initialName }: { initialName: string }) => (
    <p>Name: {initialName}</p>
  ),
}));

async function renderPage({
  canManage = true,
  name,
}: {
  canManage?: boolean;
  name?: string;
}) {
  vi.mocked(authorization).mockResolvedValue({
    requireHubAccess: vi.fn(),
    checkPermission: vi.fn(async () => ({ success: canManage })),
  } as never);
  getSettings.mockResolvedValue(ApiResult.success({ tenantId: "1", name }));
  render(await OrganizationFormsSettingsPage());
}

describe("Organization settings", () => {
  it("starts with the organization's name", async () => {
    // Act
    await renderPage({ name: "Contoso" });

    // Assert
    expect(screen.getByText("Name: Contoso")).toBeTruthy();
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings.map((h) => h.textContent)).toEqual([
      "General",
      "Form management",
    ]);
  });

  it("leaves the name out when the API does not return it", async () => {
    // Act
    await renderPage({});

    // Assert
    expect(screen.queryByText("General")).toBeNull();
    expect(screen.getByText("Form settings")).toBeTruthy();
  });

  it("shows nothing to people who may not change the settings", async () => {
    // Act
    await renderPage({ canManage: false, name: "Contoso" });

    // Assert
    expect(screen.queryByText("Name: Contoso")).toBeNull();
    expect(getSettings).not.toHaveBeenCalled();
  });
});
