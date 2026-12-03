import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AzureBlobStorageProvider } from "../azure-storage-provider";

beforeEach(() => {
  vi.stubEnv("STORAGE_PROVIDER", "azure");
  vi.stubEnv("STORAGE_AZURE_ACCOUNT_NAME", "account");
  vi.stubEnv("STORAGE_AZURE_ACCOUNT_KEY", btoa("account-key"));
  vi.stubEnv("STORAGE_AZURE_ENDPOINT", "account.blob.core.windows.net");
  vi.stubEnv("STORAGE_IS_PRIVATE", "true");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

it("returns the expiry its read query is signed for", async () => {
  // Arrange
  const provider = new AzureBlobStorageProvider();

  // Act
  const { query, expiresOn, expiresInSeconds } =
    await provider.generateReadTokenQuery("content", "f/1/a.png", 30);

  // Assert
  expect(new URLSearchParams(query).get("se")).toBe("2026-12-02T10:30:00Z");
  expect(expiresOn).toEqual(new Date("2026-12-02T10:30:00Z"));
  expect(expiresInSeconds).toBe(1800);
});
