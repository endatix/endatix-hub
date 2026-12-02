import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { WebhookSettings } from "../webhook-settings";

vi.mock("../../application/actions/update-webhook-settings.action", () => ({
  updateWebhookSettingsAction: vi.fn(),
}));
vi.mock("../../application/actions/get-tenant-settings.action", () => ({
  getTenantSettingsAction: vi.fn().mockResolvedValue({ kind: 0, value: { webHookSettingsJson: null } }),
}));

it("posts the webhook settings version the form read with each save", () => {
  // Arrange
  const tag = '"6f1c2a9e-0000-4000-8000-000000000001"';

  // Act
  const { container } = render(<WebhookSettings formId="42" webHookTag={tag} />);

  // Assert
  expect(container.querySelector<HTMLInputElement>('input[name="webHookTag"]')?.value).toBe(tag);
});
