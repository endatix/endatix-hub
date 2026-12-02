import { expect, it, vi } from "vitest";
import { saveEndpointAction } from "../save-endpoint.action";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { Result } from "@/lib/result/result";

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
  expect(result).toMatchObject({ value: { secret: "test-only", previousValidUntil: null } });
  expect(revalidatePath).toHaveBeenCalledWith("/forms/321/connect/webhooks");
});

it.each(["http://receiver.example/events", "not a url"])("refuses the non-HTTPS address %s without calling the API", async (url) => {
  // Arrange
  request.mockClear();

  // Act
  const result = await saveEndpointAction(null, { kind: "create", url, description: "", events: ["submission_closed"] });

  // Assert
  expect(Result.isError(result)).toBe(true);
  expect(request).not.toHaveBeenCalled();
});

it("refreshes the list and reports the API's reason when the endpoint changed since it was read", async () => {
  // Arrange
  revalidatePath.mockClear();
  request.mockResolvedValueOnce(ApiResult.httpStatusError(409, "The webhook endpoint has changed."));

  // Act
  const result = await saveEndpointAction("321", { kind: "disable", id: "7", version: "2" });

  // Assert
  expect(Result.isError(result) && result.message).toBe("The webhook endpoint has changed.");
  expect(revalidatePath).toHaveBeenCalledWith("/forms/321/connect/webhooks");
});
