import { expect, it, vi } from "vitest";
import { EndatixApi } from "../../endatix-api";

const tag = '"6f1c2a9e-0000-4000-8000-000000000001"';
const api = () => new EndatixApi("session", { baseUrl: "https://example.test/api" });

it("carries the form's webhook settings tag from the read", async () => {
  // Arrange
  const client = api();
  vi.spyOn(client, "get").mockResolvedValue({ success: true, data: { id: "42", name: "Survey" }, eTag: tag });

  // Act
  const result = await client.forms.get("42");

  // Assert
  expect(result).toMatchObject({ success: true, data: { id: "42", webHookTag: tag } });
});

it("sends the webhook settings tag the editor read as If-Match", async () => {
  // Arrange
  const client = api();
  const patch = vi.spyOn(client, "patch").mockResolvedValue({ success: true, data: undefined });

  // Act
  await client.forms.update("42", { webHookSettingsJson: "" }, { webHookTag: tag });

  // Assert
  expect(patch).toHaveBeenCalledWith("/forms/42", { webHookSettingsJson: "" }, { headers: { "If-Match": tag } });
});

it("refuses a webhook settings tag that is not one strong entity tag", async () => {
  // Arrange
  const client = api();
  const patch = vi.spyOn(client, "patch");

  // Act
  const result = await client.forms.update("42", { webHookSettingsJson: "" }, { webHookTag: 'W/"x", *' });

  // Assert
  expect(result.success).toBe(false);
  expect(patch).not.toHaveBeenCalled();
});
