import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import FormWebhooks from "@/app/(main)/forms/[formId]/connect/webhooks/page";
import { Result } from "@/lib/result/result";

const requireAllPermissions = vi.fn();
const loadForm = vi.fn();

vi.mock("@/features/auth/authorization", async importOriginal => ({
  ...await importOriginal<typeof import("@/features/auth/authorization")>(),
  authorization: async () => ({ requireAllPermissions }),
}));
vi.mock("@/features/forms/form-workspace/load-workspace-form.server", () => ({
  loadWorkspaceForm: (...args: unknown[]) => loadForm(...args),
}));

const params = Promise.resolve({ formId: "321" });
const searchParams = Promise.resolve({});
vi.mock("@/features/integrations/manage-webhooks/webhook-endpoints-section", () => ({
  WebhookEndpointsSection: () => null,
}));

it("checks the editor grant before loading the form", async () => {
  // Arrange
  requireAllPermissions.mockRejectedValueOnce(new Error("forbidden"));

  // Act & Assert
  await expect(FormWebhooks({ params, searchParams })).rejects.toThrow("forbidden");
  expect(requireAllPermissions).toHaveBeenCalledWith(["access.apps.hub", "forms.edit"]);
  expect(loadForm).not.toHaveBeenCalled();
});

it("opens the requested form’s Connect workspace after authorization", async () => {
  // Arrange
  loadForm.mockResolvedValueOnce(Result.success({ id: "321" }));

  // Act
  render(await FormWebhooks({ params, searchParams }));

  // Assert
  expect(loadForm).toHaveBeenCalledWith("321", "connect");
  expect(screen.getByRole("heading", { name: "Connect" })).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Webhooks", selected: true })).toBeTruthy();
});
