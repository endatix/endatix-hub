import { act, renderHook } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ClientStorageConfig } from "@endatix/storage-azure";
import { IMAGE_SERVICE_CONFIG } from "../../infrastructure/image-service";
import type { StorageReadRuntime } from "../../infrastructure/fetch-storage-read-urls";
import {
  AssetStorageClientProvider,
  useAssetStorage,
} from "../../ui/asset-storage.context";

vi.mock("../../infrastructure/fetch-storage-read-urls", () => ({
  fetchStorageReadUrls: vi.fn(),
}));

import { fetchStorageReadUrls } from "../../infrastructure/fetch-storage-read-urls";
import { READ_URL_FLUSH_DEBOUNCE_MS } from "../../application/read-url-queue";

const mockStorageConfig: ClientStorageConfig = {
  isEnabled: true,
  isPrivate: true,
  hostName: "testaccount.blob.core.windows.net",
  protocol: "https",
  containerNames: {
    USER_FILES: "user-files",
    CONTENT: "content",
  },
  imageConfig: IMAGE_SERVICE_CONFIG,
};

const blobUrl =
  "https://testaccount.blob.core.windows.net/content/folder/file.jpg";
const formRuntime: StorageReadRuntime = { policyName: "hub", formId: "f1" };
const lifetimeSeconds = 900;

function answerWithGrants(tag: string) {
  vi.mocked(fetchStorageReadUrls).mockImplementation(async (urls) => ({
    resolved: Object.fromEntries(
      urls.map((url) => [
        url,
        {
          url: `${url}?sig=${tag}`,
          expiresOn: new Date(Date.now() + lifetimeSeconds * 1_000).toISOString(),
          expiresInSeconds: lifetimeSeconds,
        },
      ]),
    ),
  }));
}

function renderContext() {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AssetStorageClientProvider config={mockStorageConfig}>
      {children}
    </AssetStorageClientProvider>
  );
  return renderHook(() => useAssetStorage(), { wrapper });
}

describe("AssetStorageClientProvider enqueuePrivateReadUrls", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(fetchStorageReadUrls).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function enqueue(
    current: { current: ReturnType<typeof useAssetStorage> },
    ...args: Parameters<ReturnType<typeof useAssetStorage>["enqueuePrivateReadUrls"]>
  ) {
    let result = new Map<string, string | null>();
    await act(async () => {
      const pending = current.current.enqueuePrivateReadUrls(...args);
      await vi.advanceTimersByTimeAsync(READ_URL_FLUSH_DEBOUNCE_MS);
      result = await pending;
    });
    return result;
  }

  it("caches a resolved grant for its runtime, reuses it, and bumps the version once", async () => {
    // Arrange
    answerWithGrants("first");
    const { result } = renderContext();
    const versionBefore = result.current.readUrlCacheVersion;

    // Act
    await enqueue(result, [blobUrl], formRuntime);
    await enqueue(result, [blobUrl], formRuntime);

    // Assert
    expect(result.current.getCachedPrivateReadUrl(blobUrl, formRuntime)).toBe(
      `${blobUrl}?sig=first`,
    );
    expect(fetchStorageReadUrls).toHaveBeenCalledTimes(1);
    expect(result.current.readUrlCacheVersion).toBe(versionBefore + 1);
  });

  it("never returns one runtime's grant for another runtime", async () => {
    // Arrange
    answerWithGrants("first");
    const { result } = renderContext();
    const submissionRuntime = { ...formRuntime, submissionId: "s1" };

    // Act
    await enqueue(result, [blobUrl], formRuntime);
    const cachedForOther = result.current.getCachedPrivateReadUrl(
      blobUrl,
      submissionRuntime,
    );
    answerWithGrants("submission");
    const resolvedForOther = await enqueue(result, [blobUrl], submissionRuntime);

    // Assert
    expect(cachedForOther).toBeNull();
    expect(resolvedForOther.get(blobUrl)).toBe(`${blobUrl}?sig=submission`);
    expect(vi.mocked(fetchStorageReadUrls).mock.calls[1][1]).toEqual(
      submissionRuntime,
    );
  });

  it("asks for rich-text images by their own request type without bumping the version", async () => {
    // Arrange
    answerWithGrants("rich");
    const { result } = renderContext();
    const versionBefore = result.current.readUrlCacheVersion;

    // Act
    const resolved = await enqueue(result, [blobUrl], formRuntime, "richTextImages");

    // Assert
    expect(resolved.get(blobUrl)).toBe(`${blobUrl}?sig=rich`);
    expect(vi.mocked(fetchStorageReadUrls).mock.calls[0][2]).toBe("richTextImages");
    expect(result.current.getCachedPrivateReadUrl(blobUrl, formRuntime)).toBeNull();
    expect(result.current.readUrlCacheVersion).toBe(versionBefore);
  });

  it("signs a URL again once its grant is due for renewal", async () => {
    // Arrange
    answerWithGrants("first");
    const { result } = renderContext();
    await enqueue(result, [blobUrl], formRuntime);
    answerWithGrants("second");

    // Act
    vi.advanceTimersByTime(lifetimeSeconds * 750);
    const renewed = await enqueue(result, [blobUrl], formRuntime);

    // Assert
    expect(renewed.get(blobUrl)).toBe(`${blobUrl}?sig=second`);
    expect(fetchStorageReadUrls).toHaveBeenCalledTimes(2);
  });

  it("signs a URL again after it is evicted", async () => {
    // Arrange
    answerWithGrants("first");
    const { result } = renderContext();
    await enqueue(result, [blobUrl], formRuntime);
    answerWithGrants("second");

    // Act
    act(() => result.current.evictPrivateReadUrl(blobUrl, formRuntime));
    const resigned = await enqueue(result, [blobUrl], formRuntime);

    // Assert
    expect(resigned.get(blobUrl)).toBe(`${blobUrl}?sig=second`);
  });
});
