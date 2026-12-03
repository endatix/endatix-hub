import { beforeEach, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { TelemetryLogger } from "@/features/telemetry";
import { authorizeFormStorageAccess } from "@/features/form-access/server";
import { clientStorageConfig } from "../../../__tests__/test-storage-config";
import { resolvePublicReadUrls } from "../resolve-read-urls";

const expiresOn = new Date("2026-12-02T10:15:00Z");
const { sign } = vi.hoisted(() => ({
  sign: vi.fn(),
}));
vi.mock("@/features/form-access/server", async (original) => ({
  ...(await original<typeof import("@/features/form-access/server")>()),
  authorizeFormStorageAccess: vi.fn(),
}));
vi.mock("@/features/asset-storage/storage-runtime", () => ({
  getActiveStorageProvider: () => ({
    isEnabled: () => true,
    generateReadTokenQuery: sign,
  }),
}));

const config = clientStorageConfig({ isPrivate: true });
const inherited = `https://${config.hostName}/content/t/2/logo.png`;
const catalogImage = `https://${config.hostName}/content/f/1/catalog.png`;
const catalog = [{ id: "a", photo: catalogImage }];
const jsonData = JSON.stringify({
  elements: [
    {
      type: "radiogroup",
      choices: [{ text: `<img src="${inherited}">`, value: "a" }],
    },
    {
      type: "imagepicker",
      choicesByUrl: {
        url: "https://example.invalid/catalog",
        imageLinkName: "photo",
      },
    },
  ],
});
const access = {
  formId: "1",
  isPublicForm: true,
  canViewFiles: true,
  canDeleteFiles: false,
  canUploadFiles: false,
};
const batch = {
  gate: { formId: "1" },
  clientConfig: config,
  urls: [inherited, catalogImage],
};

beforeEach(() => {
  sign.mockResolvedValue({
    query: "signature",
    expiresOn,
    expiresInSeconds: 900,
  });
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(
    Result.success({ ...access, definitionJson: jsonData }),
  );
});

it("uses only referenced authored images from the gate's snapshot", async () => {
  // Act
  const result = await resolvePublicReadUrls({
    ...batch,
    richTextImages: true,
  });

  // Assert
  expect(result).toEqual(
    Result.success({
      resolved: {
        [inherited]: {
          url: `${inherited}?signature`,
          expiresOn: "2026-12-02T10:15:00.000Z",
          expiresInSeconds: 900,
        },
        [catalogImage]: { error: expect.any(String) },
      },
    }),
  );
  expect(authorizeFormStorageAccess).toHaveBeenCalledWith(batch.gate, {
    hubAccessToken: undefined,
    withDefinition: true,
  });
  expect(sign).toHaveBeenCalledTimes(1);
});

it("keeps private images supplied by a native choice catalog on the normal read path", async () => {
  // Act
  const result = await resolvePublicReadUrls({
    ...batch,
    urls: catalog.map((choice) => choice.photo),
  });

  // Assert
  expect(result).toEqual(
    Result.success({
      resolved: {
        [catalogImage]: {
          url: `${catalogImage}?signature`,
          expiresOn: "2026-12-02T10:15:00.000Z",
          expiresInSeconds: 900,
        },
      },
    }),
  );
});

it.each([
  ["selected no definition", undefined, "The gate selected no form definition"],
  ["could not read the definition", { loadError: new Error("API down") }, "API down"],
])("fails closed when the gate %s", async (_label, definitionJson, cause) => {
  // Arrange
  const logError = vi
    .spyOn(TelemetryLogger, "error")
    .mockImplementation(() => undefined);
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(
    Result.success({ ...access, definitionJson }),
  );

  // Act
  const result = await resolvePublicReadUrls({
    ...batch,
    urls: [inherited],
    richTextImages: true,
  });

  // Assert
  expect(result).toEqual(
    Result.success({
      resolved: { [inherited]: { error: "Form definition could not be loaded" } },
    }),
  );
  expect(sign).not.toHaveBeenCalled();
  expect(logError).toHaveBeenCalledExactlyOnceWith(
    "Failed to load the form definition for rich-text images",
    expect.objectContaining({ message: cause }),
    { formId: access.formId },
    "asset-storage.read-urls",
  );
  logError.mockRestore();
});

it.each([
  ["malformed JSON", "{not json"],
  ["JSON that is not an object", "[1, 2]"],
])("reports a snapshot with %s as a definition load failure", async (_label, definitionJson) => {
  // Arrange
  const logError = vi
    .spyOn(TelemetryLogger, "error")
    .mockImplementation(() => undefined);
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(
    Result.success({ ...access, definitionJson }),
  );

  // Act
  const result = await resolvePublicReadUrls({
    ...batch,
    urls: [inherited],
    richTextImages: true,
  });

  // Assert
  expect(result).toEqual(
    Result.success({
      resolved: { [inherited]: { error: "Form definition could not be loaded" } },
    }),
  );
  expect(sign).not.toHaveBeenCalled();
  expect(logError).toHaveBeenCalledExactlyOnceWith(
    "Failed to load the form definition for rich-text images",
    expect.any(Error),
    { formId: access.formId },
    "asset-storage.read-urls",
  );
  logError.mockRestore();
});

it("treats an empty snapshot as a definition with no images", async () => {
  // Arrange
  vi.mocked(authorizeFormStorageAccess).mockResolvedValue(
    Result.success({ ...access, definitionJson: "" }),
  );

  // Act
  const result = await resolvePublicReadUrls({
    ...batch,
    urls: [inherited],
    richTextImages: true,
  });

  // Assert
  expect(result).toEqual(
    Result.success({
      resolved: { [inherited]: { error: "Image is not in the form definition" } },
    }),
  );
});
