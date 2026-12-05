import { act, render, renderHook } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { READ_URL_FLUSH_DEBOUNCE_MS } from "../../application/read-url-queue";
import { AssetStorageClientProvider } from "../../ui/asset-storage.context";
import { usePrivateStorageDisplayUrl } from "../../ui/use-resolved-private-storage-url";
import { clientStorageConfig } from "../test-storage-config";

vi.mock("../../infrastructure/fetch-storage-read-urls", () => ({
  fetchStorageReadUrls: vi.fn(),
}));

import { fetchStorageReadUrls } from "../../infrastructure/fetch-storage-read-urls";

const blobUrl =
  "https://testaccount.blob.core.windows.net/user-files/s/f1/s1/photo.jpg";

function wrapperFor(isPrivate: boolean) {
  const config = clientStorageConfig({ isPrivate });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <AssetStorageClientProvider config={config}>
        {children}
      </AssetStorageClientProvider>
    );
  };
}

function Probe({ seen }: { seen: string[] }) {
  const { displayUrl } = usePrivateStorageDisplayUrl(blobUrl);
  if (displayUrl) seen.push(displayUrl);
  return null;
}

/** One provider kept while the image mounts and unmounts, the way a page keeps it. */
function renderToggledProbe(seen: string[]) {
  const config = clientStorageConfig({ isPrivate: true });
  const page = (show: boolean) => (
    <AssetStorageClientProvider config={config}>
      {show ? <Probe seen={seen} /> : null}
    </AssetStorageClientProvider>
  );
  const view = render(page(true));
  return {
    remount: () => {
      view.rerender(page(false));
      view.rerender(page(true));
    },
  };
}

describe("usePrivateStorageDisplayUrl refresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("signs the URL again after refresh (expired read token)", async () => {
    vi.mocked(fetchStorageReadUrls)
      .mockResolvedValueOnce({
        resolved: { [blobUrl]: { url: `${blobUrl}?sig=first` } },
      })
      .mockResolvedValueOnce({
        resolved: { [blobUrl]: { url: `${blobUrl}?sig=second` } },
      });

    const { result } = renderHook(() => usePrivateStorageDisplayUrl(blobUrl), {
      wrapper: wrapperFor(true),
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(READ_URL_FLUSH_DEBOUNCE_MS);
    });
    expect(result.current.displayUrl).toBe(`${blobUrl}?sig=first`);

    act(() => {
      result.current.refresh();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(READ_URL_FLUSH_DEBOUNCE_MS);
    });

    expect(result.current.displayUrl).toBe(`${blobUrl}?sig=second`);
    expect(fetchStorageReadUrls).toHaveBeenCalledTimes(2);
  });

  it("does nothing for public storage", async () => {
    const { result } = renderHook(() => usePrivateStorageDisplayUrl(blobUrl), {
      wrapper: wrapperFor(false),
    });

    act(() => {
      result.current.refresh();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(READ_URL_FLUSH_DEBOUNCE_MS);
    });

    expect(result.current.displayUrl).toBe(blobUrl);
    expect(fetchStorageReadUrls).not.toHaveBeenCalled();
  });

  it("uses a live grant on remount and signs again once it is due for renewal", async () => {
    // Arrange
    const lifetimeSeconds = 900;
    const grant = (tag: string) => ({
      resolved: {
        [blobUrl]: {
          url: `${blobUrl}?sig=${tag}`,
          expiresOn: new Date(Date.now() + lifetimeSeconds * 1_000).toISOString(),
          expiresInSeconds: lifetimeSeconds,
        },
      },
    });
    vi.mocked(fetchStorageReadUrls)
      .mockReset()
      .mockResolvedValueOnce(grant("first"))
      .mockResolvedValueOnce(grant("second"));
    const seen: string[] = [];
    const flush = () =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(READ_URL_FLUSH_DEBOUNCE_MS);
      });

    // Act
    const { remount } = renderToggledProbe(seen);
    await flush();
    remount();
    await flush();
    vi.advanceTimersByTime(lifetimeSeconds * 750);
    remount();
    await flush();

    // Assert
    expect([...new Set(seen)]).toEqual([`${blobUrl}?sig=first`, `${blobUrl}?sig=second`]);
    expect(fetchStorageReadUrls).toHaveBeenCalledTimes(2);
  });
});
