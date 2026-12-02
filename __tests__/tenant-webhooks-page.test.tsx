import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import TenantWebhooks from "@/app/(main)/integrations/webhooks/page";

const checkPermission = vi.fn();
vi.mock("@/features/auth/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authorization")>()),
  authorization: async () => ({ requireHubAccess: vi.fn(), checkPermission }),
}));
vi.mock("@/features/integrations/manage-webhooks/webhook-endpoints-section", () => ({
  WebhookEndpointsSection: ({ formId }: { formId: string | null }) => <p>Tenant endpoints {String(formId)}</p>,
}));

it("shows the tenant-managed notice without endpoint controls to an editor", async () => {
  // Arrange
  checkPermission.mockResolvedValue({ success: false });

  // Act
  render(await TenantWebhooks({ searchParams: Promise.resolve({}) }));

  // Assert
  expect(checkPermission).toHaveBeenCalledWith("tenant.settings.manage");
  expect(screen.getByText(/Connections and tenant webhooks are managed by tenant admins/)).toBeTruthy();
  expect(screen.getByText(/Tenant webhooks, signing secrets and delivery logs/)).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByRole("button", { name: "Add endpoint" })).toBeNull();
});

it("gives a tenant admin the tenant endpoint controls without the editor notice", async () => {
  // Arrange
  checkPermission.mockResolvedValue({ success: true });

  // Act
  render(await TenantWebhooks({ searchParams: Promise.resolve({}) }));

  // Assert
  expect(screen.getByText("Tenant endpoints null")).toBeTruthy();
  expect(screen.queryByText(/managed by tenant admins/i)).toBeNull();
});
