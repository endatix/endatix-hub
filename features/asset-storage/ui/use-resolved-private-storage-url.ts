"use client";

import { isCanonicalStorageObjectUrl } from "../utils";
import { useCallback, useLayoutEffect, useState } from "react";
import type { StorageReadRuntime } from "../infrastructure/fetch-storage-read-urls";
import { useAssetStorage, type AssetStorageContextValue } from "./asset-storage.context";
import { useStorageReadRuntime } from "./use-storage-read-runtime";

export type PrivateStorageDisplayUrlResult = {
  displayUrl: string;
  isResolving: boolean;
};

export type PrivateStorageDisplayUrlWithRefresh =
  PrivateStorageDisplayUrlResult & {
    /** Evicts the cached presigned URL and signs it again. No-op for public or inline URLs. */
    refresh: () => void;
  };

export type UsePrivateStorageDisplayUrlOptions = {
  /** When false, skips presign until enabled (viewport lazy load). */
  enabled?: boolean;
};

type Resolution = { raw: string; displayUrl: string };

function isPrivateStorageObject(
  raw: string,
  config: { isEnabled?: boolean; isPrivate?: boolean } | null,
): boolean {
  if (raw.length === 0 || raw.startsWith("data:") || !raw.startsWith("http")) {
    return false;
  }
  return Boolean(config?.isEnabled && config.isPrivate) && isCanonicalStorageObjectUrl(raw);
}

function showing(raw: string, displayUrl: string) {
  return (shown: Resolution | null): Resolution =>
    shown?.raw === raw && shown.displayUrl === displayUrl ? shown : { raw, displayUrl };
}

function resolveDisplayUrl(
  { raw, runtime }: { raw: string; runtime: StorageReadRuntime | null },
  storage: Pick<AssetStorageContextValue, "getCachedPrivateReadUrl" | "enqueuePrivateReadUrls">,
  show: (displayUrl: string) => void,
): (() => void) | undefined {
  const live = storage.getCachedPrivateReadUrl(raw, runtime);
  if (live !== null) {
    show(live);
    return undefined;
  }
  let cancelled = false;
  void storage.enqueuePrivateReadUrls([raw], runtime).then((batch) => {
    if (!cancelled) show(batch.get(raw) ?? "");
  });
  return () => {
    cancelled = true;
  };
}

function useResign(
  raw: string,
  active: boolean,
  getReadRuntime: () => StorageReadRuntime | null,
) {
  const { evictPrivateReadUrl } = useAssetStorage();
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => {
    if (!active) return;
    evictPrivateReadUrl(raw, getReadRuntime());
    setAttempt((current) => current + 1);
  }, [active, evictPrivateReadUrl, raw, getReadRuntime]);
  return { attempt, refresh };
}

function useQueuedDisplayUrl(raw: string, active: boolean) {
  const { getCachedPrivateReadUrl, enqueuePrivateReadUrls, readUrlCacheVersion } =
    useAssetStorage();
  const getReadRuntime = useStorageReadRuntime();
  const { attempt, refresh } = useResign(raw, active, getReadRuntime);
  const [resolution, setResolution] = useState<Resolution | null>(null);

  useLayoutEffect(() => {
    if (!active) return;
    const storage = { getCachedPrivateReadUrl, enqueuePrivateReadUrls };
    const show = (displayUrl: string) => setResolution(showing(raw, displayUrl));
    return resolveDisplayUrl({ raw, runtime: getReadRuntime() }, storage, show);
    // readUrlCacheVersion: another reader's refresh or renewal of this grant reaches this one too.
  }, [active, raw, attempt, readUrlCacheVersion, getCachedPrivateReadUrl, enqueuePrivateReadUrls, getReadRuntime]);

  const displayUrl = resolution?.raw === raw ? resolution.displayUrl : null;
  return { displayUrl, refresh };
}

/**
 * Resolves a storage object URL for display through the shared read queue, which reuses this
 * runtime's live grant and signs only when there is none. Never returns an unsigned private
 * blob URL while resolution is in progress. Call `refresh` when the media fails to load
 * (expired read token) to sign again.
 */
export function usePrivateStorageDisplayUrl(
  rawUrl: string | undefined,
  options?: UsePrivateStorageDisplayUrlOptions,
): PrivateStorageDisplayUrlWithRefresh {
  const enabled = options?.enabled ?? true;
  const { config } = useAssetStorage();
  const raw = rawUrl ?? "";
  const needsResolve = isPrivateStorageObject(raw, config);
  const { displayUrl, refresh } = useQueuedDisplayUrl(raw, enabled && needsResolve);

  if (!enabled) {
    return { displayUrl: "", isResolving: true, refresh };
  }
  if (!needsResolve) {
    return { displayUrl: raw, isResolving: false, refresh };
  }
  if (displayUrl === null) {
    return { displayUrl: "", isResolving: true, refresh };
  }
  return { displayUrl, isResolving: false, refresh };
}
