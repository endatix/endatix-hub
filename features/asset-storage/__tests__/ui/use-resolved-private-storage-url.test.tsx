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

/** A read-urls answer whose grant for `blobUrl` lives 900 seconds from now. */
function grant(tag: string) {
  return {
    resolved: {
      [blobUrl]: {
        url: `${blobUrl}?sig=${tag}`,
        expiresOn: new Date(Date.now() + 900_000).toISOString(),
        expiresInSeconds: 900,
      },
    },
  };
}

const flush = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(READ_URL_FLUSH_DEBOUNCE_MS);
  });

function Probe({ seen, all }: { seen: string[]; all?: boolean }) {
  const { displayUrl } = usePrivateStorageDisplayUrl(blobUrl);
  if (all || displayUrl) seen.push(displayUrl);
  return null;
}

/** One provider kept while the image mounts and unmounts, the way a page keeps it. */
function renderToggledProbe(seen: string[], options: { all?: boolean } = {}) {
  const config = clientStorageConfig({ isPrivate: true });
  const page = (show: boolean) => (
    <AssetStorageClientProvider config={config}>
      {show ? <Probe seen={seen} all={options.all} /> : null}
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
    vi.mocked(fetchStorageReadUrls)
      .mockReset()
      .mockResolvedValueOnce(grant("first"))
      .mockResolvedValueOnce(grant("second"));
    const seen: string[] = [];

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

  it("shows a live grant within the remount itself, before any queue round trip", async () => {
    // Arrange
    vi.mocked(fetchStorageReadUrls).mockReset().mockResolvedValue(grant("live"));
    const seen: string[] = [];
    const { remount } = renderToggledProbe(seen, { all: true });
    await flush();
    seen.length = 0;

    // Act
    remount();

    // Assert
    expect(seen.at(-1)).toBe(`${blobUrl}?sig=live`);
    expect(fetchStorageReadUrls).toHaveBeenCalledTimes(1);
  });

  it("shows the renewed grant in every reader of the URL when one of them refreshes", async () => {
    // Arrange
    vi.mocked(fetchStorageReadUrls)
      .mockReset()
      .mockResolvedValueOnce(grant("first"))
      .mockResolvedValueOnce(grant("second"));
    const shown: Record<string, string> = {};
    let refreshA = () => {};
    function Reader({ name }: { name: string }) {
      const { displayUrl, refresh } = usePrivateStorageDisplayUrl(blobUrl);
      shown[name] = displayUrl;
      if (name === "a") refreshA = refresh;
      return null;
    }
    render(
      <AssetStorageClientProvider config={clientStorageConfig({ isPrivate: true })}>
        <Reader name="a" />
        <Reader name="b" />
      </AssetStorageClientProvider>,
    );
    await flush();

    // Act
    act(() => refreshA());
    await flush();

    // Assert
    expect(shown).toEqual({ a: `${blobUrl}?sig=second`, b: `${blobUrl}?sig=second` });
    expect(fetchStorageReadUrls).toHaveBeenCalledTimes(2);
  });
});
