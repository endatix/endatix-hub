import { beforeEach, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { createHubContentAccess } from "@/features/form-access/server";
import { clientStorageConfig } from "../../../__tests__/test-storage-config";
import { resolveHubReadUrls } from "../resolve-read-urls";

const expiresOn = new Date("2026-12-02T10:15:00Z");
const { sign, canReadObject } = vi.hoisted(() => ({
  sign: vi.fn(),
  canReadObject: vi.fn(),
}));
vi.mock("@/features/form-access/server", async (original) => ({
  ...(await original<typeof import("@/features/form-access/server")>()),
  createHubContentAccess: vi.fn(() => ({ canReadObject, ownsItem: vi.fn() })),
}));
vi.mock("@/features/asset-storage/storage-runtime", () => ({
  getActiveStorageProvider: () => ({
    isEnabled: () => true,
    generateReadTokenQuery: sign,
  }),
}));

const config = clientStorageConfig({ isPrivate: true });
const own = `https://${config.hostName}/content/f/1/own.png`;
const otherItem = `https://${config.hostName}/content/f/9/other.png`;
const answerFile = `https://${config.hostName}/user-files/s/1/5/answer.pdf`;
const scope = { formId: "1", submissionId: "5" };

beforeEach(() => {
  sign.mockReset().mockResolvedValue({ query: "signature", expiresOn, expiresInSeconds: 900 });
  canReadObject.mockReset().mockImplementation(async (blobName: string) => blobName.startsWith("f/1/"));
});

it("signs only the content objects the caller may read, with the caller's credential", async () => {
  // Act
  const result = await resolveHubReadUrls({
    scope,
    accessToken: "caller-token",
    urls: [own, otherItem, answerFile],
    clientConfig: config,
  });

  // Assert
  expect(result).toEqual(
    Result.success({
      resolved: {
        [own]: expect.objectContaining({ url: `${own}?signature` }),
        [otherItem]: { error: "Content object is not available" },
        [answerFile]: expect.objectContaining({ url: `${answerFile}?signature` }),
      },
    }),
  );
  expect(createHubContentAccess).toHaveBeenCalledWith("caller-token", scope, expect.any(Function));
  expect(canReadObject).toHaveBeenCalledWith("f/9/other.png", "content/f/9/other.png");
  expect(sign).toHaveBeenCalledTimes(2);
});

it("makes no ownership reads for public storage", async () => {
  // Arrange
  const publicConfig = clientStorageConfig({ isPrivate: false });
  const url = `https://${publicConfig.hostName}/content/f/9/other.png`;

  // Act
  const result = await resolveHubReadUrls({ scope, urls: [url], clientConfig: publicConfig });

  // Assert
  expect(result).toEqual(Result.success({ resolved: { [url]: { url } } }));
  expect(canReadObject).not.toHaveBeenCalled();
});
