import { beforeEach, expect, it, vi } from "vitest";
import { ApiResult } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { TelemetryLogger } from "@/features/telemetry";
import { clientStorageConfig } from "../../../__tests__/test-storage-config";
import { resolveHubReadUrls } from "../resolve-read-urls";

const expiresOn = new Date("2026-12-02T10:15:00Z");
const { sign, getForm, getTemplate, getDefinition, getDraft } = vi.hoisted(() => ({
  sign: vi.fn(),
  getDraft: vi.fn(),
  getForm: vi.fn(),
  getTemplate: vi.fn(),
  getDefinition: vi.fn(),
}));
vi.mock("@/lib/endatix-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/endatix-api")>();
  class MockEndatixApi {
    forms = { get: getForm, drafts: { get: getDraft } };
    definitions = { get: getDefinition };
    formTemplates = { get: getTemplate };
  }
  return { ...actual, EndatixApi: MockEndatixApi };
});
vi.mock("@/features/asset-storage/storage-runtime", () => ({
  getActiveStorageProvider: () => ({ isEnabled: () => true, generateReadTokenQuery: sign }),
}));

const config = clientStorageConfig({ isPrivate: true });
const content = (key: string) => `https://${config.hostName}/content/${key}`;
const own = content("f/1/own.png");
const otherItem = content("f/9/other.png");
const ownTemplate = content("t/7/own.png");

beforeEach(() => {
  sign.mockReset().mockResolvedValue({ query: "signature", expiresOn, expiresInSeconds: 900 });
  getForm.mockReset().mockImplementation(async (id: string) =>
    id === "1" ? ApiResult.success({ id, activeDefinitionId: "11" }) : ApiResult.notFoundError("Not found"),
  );
  getTemplate.mockReset().mockImplementation(async (id: string) =>
    id === "7" ? ApiResult.success({ id, jsonData: "{}" }) : ApiResult.notFoundError("Not found"),
  );
  getDefinition.mockReset().mockResolvedValue(ApiResult.success({ jsonData: "{}" }));
  getDraft.mockReset().mockResolvedValue(ApiResult.notFoundError("No draft"));
});

it("signs objects of the signed-in tenant's forms and templates only", async () => {
  // Act
  const result = await resolveHubReadUrls({
    scope: { formId: "1" },
    urls: [own, ownTemplate, otherItem],
    clientConfig: config,
  });

  // Assert
  expect(result).toEqual(
    Result.success({
      resolved: {
        [own]: expect.objectContaining({ url: `${own}?signature` }),
        [ownTemplate]: expect.objectContaining({ url: `${ownTemplate}?signature` }),
        [otherItem]: { error: "Content object is not available" },
      },
    }),
  );
  expect(sign).toHaveBeenCalledTimes(2);
});

it("refuses without signing when the API gives no answer", async () => {
  // Arrange
  const logError = vi.spyOn(TelemetryLogger, "error").mockImplementation(() => undefined);
  getForm.mockResolvedValue(ApiResult.serverError("API down"));

  // Act
  const result = await resolveHubReadUrls({ scope: {}, urls: [own], clientConfig: config });

  // Assert
  expect(result).toEqual(
    Result.success({ resolved: { [own]: { error: "Content access could not be checked" } } }),
  );
  expect(sign).not.toHaveBeenCalled();
  expect(logError).toHaveBeenCalledOnce();
  logError.mockRestore();
});

it("reads no ownership for objects the path rules already refuse, or with storage off", async () => {
  // Arrange
  const outsideFolder = content("x/1/a.png");

  // Act
  await resolveHubReadUrls({ scope: {}, urls: [outsideFolder], clientConfig: config });
  await resolveHubReadUrls({
    scope: {},
    urls: [own],
    clientConfig: clientStorageConfig({ isPrivate: true, isEnabled: false }),
  });

  // Assert
  expect(getForm).not.toHaveBeenCalled();
  expect(getTemplate).not.toHaveBeenCalled();
});

it.each([
  ["an encoded path separator", content("f/1/a%2Fb.png")],
  ["an encoded backslash", content("f/1/a%5Cb.png")],
  ["a malformed escape", content("f/1/%E0%A4%A.png")],
])("signs nothing for a content key with %s, even in the caller's own form", async (_name, url) => {
  // Act
  const result = await resolveHubReadUrls({ scope: { formId: "1" }, urls: [url], clientConfig: config });

  // Assert
  expect(result).toEqual(
    Result.success({ resolved: { [url]: { error: "URL does not match configured storage" } } }),
  );
  expect(sign).not.toHaveBeenCalled();
});

it("does not take an encoded item id as the caller's own item", async () => {
  // Arrange
  const encodedId = content("f/%31/x.png");

  // Act
  const result = await resolveHubReadUrls({ scope: {}, urls: [encodedId], clientConfig: config });

  // Assert
  expect(result).toEqual(
    Result.success({ resolved: { [encodedId]: { error: "Content object is not available" } } }),
  );
  expect(getForm).toHaveBeenCalledExactlyOnceWith("%31");
  expect(sign).not.toHaveBeenCalled();
});
