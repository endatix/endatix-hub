import { expect, it, vi } from "vitest";
import { saveEndpointAction } from "../save-endpoint.action";

const requireAllPermissions = vi.fn();
const request = vi.fn();
const revalidatePath = vi.fn();
vi.mock("@/auth", () => ({ auth: async () => ({ accessToken: "fixture" }) }));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => revalidatePath(path) }));
vi.mock("@/features/auth/authorization", async () => ({
  ...await import("@/features/auth/authorization/domain/permissions"),
  authorization: async () => ({ requireAllPermissions }),
}));
vi.mock("@/lib/endatix-api", () => ({ EndatixApi: class { request = request; } }));

it("requires the tenant management grant before attempting a tenant change", async () => {
  // Arrange
  requireAllPermissions.mockRejectedValueOnce(new Error("denied"));

  // Act & Assert
  await expect(saveEndpointAction(null, { kind: "delete", id: "321", version: "1" })).rejects.toThrow("denied");
  expect(requireAllPermissions).toHaveBeenCalledWith(["access.apps.hub", "tenant.settings.manage"]);
  expect(request).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("returns only the issued secret and refreshes the form page on successful creation", async () => {
  // Arrange
  request.mockResolvedValueOnce({ success: true, data: { signingSecret: "test-only", endpoint: {} } });
  const url = "https://receiver.example/events";

  // Act
  const result = await saveEndpointAction("321", { kind: "create", url, description: "Survey", events: ["submission_closed"] });

  // Assert
  expect(requireAllPermissions).toHaveBeenCalledWith(["access.apps.hub", "forms.edit"]);
  expect(request).toHaveBeenCalledWith("/forms/321/webhook-endpoints", {
    method: "POST", body: { url, name: "Survey", events: ["submission_closed"] },
  });
  expect(result).toMatchObject({ value: "test-only" });
  expect(revalidatePath).toHaveBeenCalledWith("/forms/321/connect/webhooks");
});
