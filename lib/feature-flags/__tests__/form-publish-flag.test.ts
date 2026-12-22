import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { flagFactoryProvider } from "../factories/flag-factory-provider";
import { formPublishFlag } from "../form-publish";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn().mockResolvedValue(undefined),
}));

beforeEach(() => flagFactoryProvider.resetForTests());
afterEach(() => vi.unstubAllEnvs());

it.each([
  [undefined, false],
  ["false", false],
  ["true", true],
])("FLAG_FORM_PUBLISH=%s is %s", async (value, expected) => {
  // Arrange
  vi.stubEnv("FLAG_FORM_PUBLISH", value);

  // Act & Assert
  await expect(formPublishFlag()).resolves.toBe(expected);
});

it.each([
  ["true", true],
  [undefined, false],
])("keeps the environment's value (%s) when PostHog runs the other flags", async (value, expected) => {
  // Arrange
  const getFactory = vi.spyOn(flagFactoryProvider, "getFactory");
  vi.stubEnv("FLAG_PROVIDER", "posthog");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "phc_test");
  vi.stubEnv("FLAG_FORM_PUBLISH", value);

  // Act & Assert
  await expect(formPublishFlag()).resolves.toBe(expected);
  expect(getFactory).not.toHaveBeenCalled();
});
