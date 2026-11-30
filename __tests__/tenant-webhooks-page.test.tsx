import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import TenantWebhooks from "@/app/(main)/integrations/webhooks/page";

const checkPermission = vi.fn();
vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: async () => ({ requireHubAccess: vi.fn(), checkPermission }),
}));

it("shows the tenant-managed notice without endpoint controls to an editor", async () => {
  // Arrange
  checkPermission.mockResolvedValue({ success: false });

  // Act
  render(await TenantWebhooks({ searchParams: Promise.resolve({}) }));

  // Assert
  expect(checkPermission).toHaveBeenCalledWith("tenant.settings.manage");
  expect(screen.getByText(/managed by tenant admins/i)).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByRole("button", { name: "Add endpoint" })).toBeNull();
});
