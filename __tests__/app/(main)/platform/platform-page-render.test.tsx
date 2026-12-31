import { isValidElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as server from "@/features/platform-admin/server";
import { PlatformAdminShell } from "@/features/platform-admin/ui/platform-admin-shell";
import { tenantManagementFlag } from "@/lib/feature-flags/flags";

vi.mock("@/features/platform-admin/server", () => ({
  requirePlatformAdmin: vi.fn(),
  listPlatformAdminUsers: vi.fn(),
  listPlatformTenants: vi.fn(),
  getPlatformDashboard: vi.fn(),
  getAuthSettings: vi.fn(),
  getEmailSettings: vi.fn(),
  getStorageSettings: vi.fn(),
  getEnvironmentSettings: vi.fn(),
}));

vi.mock("@/features/auth/authorization", () => ({
  authorization: vi.fn().mockResolvedValue({
    getAuthorizationData: vi.fn().mockResolvedValue({ kind: "error" }),
  }),
  AuthorizationResult: { isSuccess: () => false },
}));

vi.mock(
  "@/features/platform-admin/list-signup-requests/list-signup-requests.server",
  () => ({ listSignupRequests: vi.fn() }),
);

vi.mock(
  "@/features/platform-admin/review-signup-request/list-signup-reviewers.server",
  () => ({ listSignupReviewers: vi.fn() }),
);

vi.mock("@/lib/branding/server", () => ({
  getBrand: vi.fn().mockResolvedValue({ shortName: "Endatix" }),
}));

vi.mock("@/lib/feature-flags/flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/feature-flags/flags")>()),
  getAllFlags: vi.fn().mockResolvedValue({ saasManagement: true }),
  tenantManagementFlag: vi.fn(),
}));

type Page = (props: Record<string, never>) => Promise<ReactElement>;
type Shell = ReactElement<{ title: string; actions?: unknown }>;

const pages: [string, string, () => Promise<unknown>][] = [
  ["/platform", "Overview", () => import("@/app/(main)/platform/page")],
  [
    "/platform/tenants",
    "Tenants",
    () => import("@/app/(main)/platform/tenants/page"),
  ],
  [
    "/platform/signup-requests",
    "Sign-up requests",
    () => import("@/app/(main)/platform/signup-requests/page"),
  ],
  [
    "/platform/admins",
    "Platform admins",
    () => import("@/app/(main)/platform/admins/page"),
  ],
  [
    "/platform/configuration/auth",
    "Auth Settings",
    () => import("@/app/(main)/platform/configuration/auth/page"),
  ],
  [
    "/platform/configuration/email",
    "Email Settings",
    () => import("@/app/(main)/platform/configuration/email/page"),
  ],
  [
    "/platform/configuration/storage",
    "Storage Settings",
    () => import("@/app/(main)/platform/configuration/storage/page"),
  ],
  [
    "/platform/configuration/environment",
    "Environment",
    () => import("@/app/(main)/platform/configuration/environment/page"),
  ],
];

async function render(load: () => Promise<unknown>): Promise<Shell> {
  const { default: page } = (await load()) as { default: Page };
  return (await page({})) as Shell;
}

beforeEach(() => {
  vi.mocked(server.requirePlatformAdmin).mockResolvedValue({
    user: { id: "7" },
  } as never);
  vi.mocked(server.listPlatformAdminUsers).mockResolvedValue({
    totalRecords: 3,
  } as never);
  vi.mocked(tenantManagementFlag).mockResolvedValue(true);
});

describe("Admin area pages", () => {
  it.each(pages)("%s shows its page to a platform admin", async (...row) => {
    const [, title, load] = row;

    // Act
    const shell = await render(load);

    // Assert
    expect(isValidElement(shell)).toBe(true);
    expect(shell.type).toBe(PlatformAdminShell);
    expect(shell.props.title).toBe(title);
  });

  it("offers no tenant creation when tenant management is off", async () => {
    // Arrange
    vi.mocked(tenantManagementFlag).mockResolvedValue(false);

    // Act
    const shell = await render(
      () => import("@/app/(main)/platform/tenants/page"),
    );

    // Assert
    expect(shell.props.actions).toBeUndefined();
  });
});
