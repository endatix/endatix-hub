import { beforeEach, expect, it, vi } from "vitest";
import { updateWebhookSettingsAction } from "../update-webhook-settings.action";

const update = vi.fn();
vi.mock("@/auth", () => ({ auth: async () => ({ accessToken: "fixture" }) }));
vi.mock("@/features/auth/authorization", () => ({
  authorization: async () => ({ requireHubAccess: vi.fn() }),
}));
vi.mock("@/lib/endatix-api", () => ({ EndatixApi: class { forms = { update }; } }));

const tag = '"6f1c2a9e-0000-4000-8000-000000000001"';
const next = '"6f1c2a9e-0000-4000-8000-000000000002"';

function clearSettings(webHookTag?: string) {
  const data = new FormData();
  data.set("formId", "42");
  data.set("useCustomSettings", "false");
  if (webHookTag) data.set("webHookTag", webHookTag);
  return data;
}

beforeEach(() => update.mockReset());

it("saves against the webhook settings tag the editor read and keeps the new one", async () => {
  // Arrange
  update.mockResolvedValueOnce({ success: true, data: undefined, eTag: next });

  // Act
  const state = await updateWebhookSettingsAction({ isSuccess: undefined }, clearSettings(tag));

  // Assert
  expect(update).toHaveBeenCalledWith("42", { webHookSettingsJson: "" }, { webHookTag: tag });
  expect(state).toEqual({ isSuccess: true, data: { webHookTag: next } });
});

it("reports the API's reason when the settings changed since they were read", async () => {
  // Arrange
  update.mockResolvedValueOnce({ success: false, error: { type: "ConflictError", message: "The webhook settings changed." } });

  // Act
  const state = await updateWebhookSettingsAction({ isSuccess: undefined }, clearSettings(tag));

  // Assert
  expect(state).toMatchObject({ isSuccess: false, formErrors: ["The webhook settings changed."] });
});

it("saves without a condition when the read carried no tag", async () => {
  // Arrange
  update.mockResolvedValueOnce({ success: true, data: undefined });

  // Act
  await updateWebhookSettingsAction({ isSuccess: undefined }, clearSettings());

  // Assert
  expect(update).toHaveBeenCalledWith("42", { webHookSettingsJson: "" }, {});
});
