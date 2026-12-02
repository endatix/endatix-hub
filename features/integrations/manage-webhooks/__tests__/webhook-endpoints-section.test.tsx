import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { WebhookEndpointsSection } from "../webhook-endpoints-section";

const request = vi.fn();
const replace = vi.fn();
vi.mock("@/auth", () => ({ auth: async () => ({ accessToken: "fixture" }) }));
vi.mock("@/lib/endatix-api", () => ({ EndatixApi: class { request = request; } }));
vi.mock("next/navigation", async original => ({
  ...await original<typeof import("next/navigation")>(),
  useRouter: () => ({ replace }), useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/forms/123/connect/webhooks",
}));
vi.mock("../save-endpoint.action", () => ({ saveEndpointAction: vi.fn() }));
const row = {
  id: "231", formId: "123", version: "3", name: "Feedback receiver",
  url: "https://receiver.example/events", isEnabled: false, events: ["submission_closed"],
  signingSecretHint: "k123", configurationMessage: "Update this destination’s configuration.",
};
const catalog = ApiResult.success({
  page: 1, pageSize: 100, totalPages: 1, totalRecords: 2,
  items: [{ eventName: "form_created" }, { eventName: "submission_closed" }],
});
beforeEach(stubResizeObserver);

it("shows the recorded hint, disabled state and configuration notice and retains pagination", async () => {
  // Arrange
  request.mockResolvedValueOnce(ApiResult.success({
    page: 1, pageSize: 10, totalPages: 2, totalRecords: 12, items: [row],
  })).mockResolvedValueOnce(catalog);

  // Act
  render(await WebhookEndpointsSection({ formId: "123", query: {} }));

  // Assert
  expect(screen.getByText("Signing secret hint: k123")).toBeTruthy();
  expect(screen.getByText("Disabled")).toBeTruthy();
  expect(screen.getByText(row.configurationMessage)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Go to next page" }));
  expect(replace).toHaveBeenCalledWith("/forms/123/connect/webhooks?page=2", { scroll: false });
});

it("offers the API event choices for an empty form but omits the tenant-only creation event", async () => {
  // Arrange
  request.mockResolvedValueOnce(ApiResult.success({ items: [] })).mockResolvedValueOnce(catalog);

  // Act
  render(await WebhookEndpointsSection({ formId: "123", query: {} }));
  fireEvent.click(screen.getByRole("button", { name: "Add endpoint" }));

  // Assert
  expect(screen.getByLabelText("submission_closed")).toBeTruthy();
  expect(screen.queryByLabelText("form_created")).toBeNull();
});

it("does not mistake an unavailable collection for an empty list", async () => {
  // Arrange
  request.mockResolvedValueOnce(ApiResult.httpStatusError(404)).mockResolvedValueOnce(catalog);

  // Act
  render(await WebhookEndpointsSection({ formId: null, query: {} }));

  // Assert
  expect(screen.getByText("Webhook endpoint management is unavailable.")).toBeTruthy();
  expect(screen.queryByText("No endpoints yet")).toBeNull();
  expect(screen.queryByRole("button", { name: "Add endpoint" })).toBeNull();
});

it("shows the unavailable notice when only the event catalog is missing", async () => {
  // Arrange
  request.mockResolvedValueOnce(ApiResult.success({ items: [] })).mockResolvedValueOnce(ApiResult.httpStatusError(404));

  // Act
  render(await WebhookEndpointsSection({ formId: null, query: {} }));

  // Assert
  expect(screen.getByText("Webhook endpoint management is unavailable.")).toBeTruthy();
});

it("reports an empty event catalog instead of offering an endpoint without events", async () => {
  // Arrange
  request.mockResolvedValueOnce(ApiResult.success({ items: [] }))
    .mockResolvedValueOnce(ApiResult.success({ items: [], page: 1, pageSize: 100, totalPages: 0, totalRecords: 0 }));

  // Act
  render(await WebhookEndpointsSection({ formId: null, query: {} }));

  // Assert
  expect(screen.queryByRole("button", { name: "Add endpoint" })).toBeNull();
  expect(screen.getByText(/no webhook events are available/i)).toBeTruthy();
});
