"use client";

import type { ClientStorageConfig } from "@endatix/storage-core";
import React, {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  PrivateReadUrlBatchQueue,
  SignedReadUrlCache,
} from "../application/read-url-queue";
import { registerProtectedFileItem } from "../use-cases/view-protected-files/ui/protected-file-item";
import { registerProtectedFilePreview } from "../use-cases/view-protected-files/ui/protected-file-preview";
import { registerProtectedImages } from "../use-cases/view-protected-files/ui/protected-image";
import { registerProtectedImageItem } from "../use-cases/view-protected-files/ui/protected-image-item";
import { registerProtectedLogoImage } from "../use-cases/view-protected-files/ui/protected-logo-image";
import { registerProtectedSignaturePad } from "../use-cases/view-protected-files/ui/protected-singaturepad";
import { fetchStorageReadUrls } from "../infrastructure/fetch-storage-read-urls";
import type {
  StorageReadRequestType,
  StorageReadRuntime,
} from "../infrastructure/fetch-storage-read-urls";

export interface AssetStorageContextValue {
  config: ClientStorageConfig | null;
  /**
   * Batches private read-url resolution (debounced) and reuses each reader's grant until it is
   * due for renewal. Prefer over direct fetchStorageReadUrls. `type` picks the read-urls body
   * (`richTextImages` for authored rich-text images); grants never cross types or runtimes.
   */
  enqueuePrivateReadUrls: (
    urls: string[],
    runtime: StorageReadRuntime | null,
    type?: StorageReadRequestType,
  ) => Promise<Map<string, string | null>>;
  /** The live grant this runtime was issued for the URL, or null. */
  getCachedPrivateReadUrl: (
    url: string,
    runtime: StorageReadRuntime | null,
  ) => string | null;
  /**
   * Drops this runtime's grant for the URL so the next resolve signs it again
   * (e.g. after the media element fails because the read token expired).
   */
  evictPrivateReadUrl: (url: string, runtime: StorageReadRuntime | null) => void;
  /** Bumped when a file read (not a rich-text image) caches a new grant. */
  readUrlCacheVersion: number;
}

export const AssetStorageContext = createContext<
  AssetStorageContextValue | undefined
>(undefined);

interface AssetStorageClientProviderProps {
  children: React.ReactNode;
  config: ClientStorageConfig | Promise<ClientStorageConfig> | null;
}

/**
 * Client-side provider for Asset Storage.
 * Private storage: presigned GET URLs via batched POST read-urls ({@link enqueuePrivateReadUrls}).
 */
export function AssetStorageClientProvider({
  children,
  config,
}: Readonly<AssetStorageClientProviderProps>) {
  const resolvedConfig = config instanceof Promise ? use(config) : config;

  useEffect(() => {
    if (!resolvedConfig?.isPrivate) {
      return;
    }

    registerProtectedFilePreview();
    registerProtectedImages();
    registerProtectedLogoImage();
    registerProtectedSignaturePad();
    registerProtectedImageItem();
    registerProtectedFileItem();
  }, [resolvedConfig?.isPrivate]);

  const [readUrlCacheVersion, setReadUrlCacheVersion] = useState(0);
  const [queue] = useState(() => {
    const grants = new SignedReadUrlCache();
    return new PrivateReadUrlBatchQueue({
      getCache: () => grants,
      fetchBatch: fetchStorageReadUrls,
      onGrantsCached: (type) => {
        if (type === "urls") {
          setReadUrlCacheVersion((version) => version + 1);
        }
      },
    });
  });

  const enqueuePrivateReadUrls = useCallback(
    (
      urls: string[],
      runtime: StorageReadRuntime | null,
      type?: StorageReadRequestType,
    ) => queue.enqueue(urls, runtime, type),
    [queue],
  );

  const getCachedPrivateReadUrl = useCallback(
    (url: string, runtime: StorageReadRuntime | null) => {
      if (!resolvedConfig?.isEnabled || !resolvedConfig?.isPrivate || !url) {
        return null;
      }

      if (url.startsWith("data:")) {
        return null;
      }

      return queue.getCached(url, runtime) ?? null;
    },
    [resolvedConfig, queue],
  );

  const evictPrivateReadUrl = useCallback(
    (url: string, runtime: StorageReadRuntime | null) => {
      queue.evict(url, runtime);
    },
    [queue],
  );

  const contextVal = useMemo(
    () => ({
      config: resolvedConfig,
      enqueuePrivateReadUrls,
      getCachedPrivateReadUrl,
      evictPrivateReadUrl,
      readUrlCacheVersion,
    }),
    [
      resolvedConfig,
      enqueuePrivateReadUrls,
      getCachedPrivateReadUrl,
      evictPrivateReadUrl,
      readUrlCacheVersion,
    ],
  );

  return (
    <AssetStorageContext value={contextVal}>{children}</AssetStorageContext>
  );
}

export function useAssetStorage(): AssetStorageContextValue {
  const context = use(AssetStorageContext);

  if (!context) {
    throw new Error(
      "useAssetStorage must be used within an AssetStorageProvider. " +
        "Wrap your component tree with <AssetStorageProvider>.",
    );
  }

  return context;
}
