import { expect, it, vi } from "vitest";
import { ApiResult } from "../../shared/api-result";
import { WebhookEndpoints } from "../webhook-endpoints";

it("sends the form endpoint's displayed version when rotating a secret", async () => {
  // Arrange
  const request = vi.fn().mockResolvedValue(ApiResult.success({ signingSecret: "fixture" }));
  const client = new WebhookEndpoints({ request });

  // Act
  await client.change("432", { kind: "rotate", id: "123", version: "7" });

  // Assert
  expect(request).toHaveBeenCalledWith("/forms/432/webhook-endpoints/123/rotate", {
    method: "POST", headers: { "If-Match": '"7"' },
  });
});

it("lists one tenant page with its API pagination metadata", async () => {
  // Arrange
  const request = vi.fn().mockResolvedValue(ApiResult.success({
    items: [], page: 2, pageSize: 10, totalPages: 5, totalRecords: 48,
  }));
  const client = new WebhookEndpoints({ request });

  // Act
  const result = await client.list(null, { page: 2, pageSize: 10 });

  // Assert
  expect(request).toHaveBeenCalledWith("/tenant-settings/webhook-endpoints?page=2&pageSize=10");
  expect(result).toMatchObject({ success: true, data: { page: 2, hasNextPage: true } });
});

it("leaves custom headers untouched when editing the description", async () => {
  // Arrange
  const request = vi.fn().mockResolvedValue(ApiResult.success({}));
  const client = new WebhookEndpoints({ request });
  const body = { url: "https://receiver.example/events", name: "New name", events: ["submission_completed"] };

  // Act
  await client.change(null, { kind: "edit", id: "543", version: "7", ...body });

  // Assert
  expect(request).toHaveBeenCalledWith("/tenant-settings/webhook-endpoints/543", {
    method: "PUT", headers: { "If-Match": '"7"' }, body,
  });
});

it("refuses an invalid form id before reading endpoints", async () => {
  // Arrange
  const request = vi.fn();
  const client = new WebhookEndpoints({ request });

  // Act
  const result = await client.list("", {});

  // Assert
  expect(result.success).toBe(false);
  expect(request).not.toHaveBeenCalled();
});

it("preserves a conflict without retrying a stale change", async () => {
  // Arrange
  const conflict = ApiResult.httpStatusError(409, "Refresh the endpoint before changing it.");
  const request = vi.fn().mockResolvedValue(conflict);
  const client = new WebhookEndpoints({ request });

  // Act
  const result = await client.change("432", { kind: "disable", id: "123", version: "1" });

  // Assert
  expect(result).toEqual(conflict);
  expect(request).toHaveBeenCalledTimes(1);
});

it("returns the issued secret with the previous secret's expiry after rotation", async () => {
  // Arrange
  const previousValidUntil = "2026-12-03T10:00:00+00:00";
  const request = vi.fn().mockResolvedValue(ApiResult.success({ signingSecret: "fixture", previousValidUntil, endpoint: {} }));
  const client = new WebhookEndpoints({ request });

  // Act
  const result = await client.change(null, { kind: "rotate", id: "123", version: "7" });

  // Assert
  expect(result).toEqual(ApiResult.success({ secret: "fixture", previousValidUntil }));
});

it("fails a creation whose receipt carries no signing secret", async () => {
  // Arrange
  const request = vi.fn().mockResolvedValue(ApiResult.success({ endpoint: {} }));
  const client = new WebhookEndpoints({ request });

  // Act
  const result = await client.change(null, { kind: "create", url: "https://receiver.example/events", name: null, events: ["submission_completed"] });

  // Assert
  expect(result.success).toBe(false);
});

it("refuses a version beyond the API's range before sending it", async () => {
  // Arrange
  const request = vi.fn();
  const client = new WebhookEndpoints({ request });

  // Act
  const result = await client.change(null, { kind: "delete", id: "123", version: "9223372036854775808" });

  // Assert
  expect(result.success).toBe(false);
  expect(request).not.toHaveBeenCalled();
});
