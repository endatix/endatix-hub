"use client";

import { isCanonicalStorageObjectUrl } from "../utils";
import { useCallback, useLayoutEffect, useState } from "react";
import { useAssetStorage } from "./asset-storage.context";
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

/** The display URL a resolve produced for `raw`, so an answer for another URL is never shown. */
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

/**
 * Resolves `raw` through the shared read queue while `active`. A live grant for this runtime is
 * shown before paint; otherwise the queue signs it. The last URL stays shown while `refresh`
 * signs it again.
 */
function useQueuedDisplayUrl(raw: string, active: boolean) {
  const { getCachedPrivateReadUrl, enqueuePrivateReadUrls, evictPrivateReadUrl } =
    useAssetStorage();
  const getReadRuntime = useStorageReadRuntime();
  const [attempt, setAttempt] = useState(0);
  const [resolution, setResolution] = useState<Resolution | null>(null);

  useLayoutEffect(() => {
    if (!active) return;
    const runtime = getReadRuntime();
    const live = getCachedPrivateReadUrl(raw, runtime);
    if (live !== null) {
      setResolution({ raw, displayUrl: live });
      return;
    }
    let cancelled = false;
    void enqueuePrivateReadUrls([raw], runtime).then((batch) => {
      if (!cancelled) setResolution({ raw, displayUrl: batch.get(raw) ?? "" });
    });
    return () => {
      cancelled = true;
    };
  }, [active, raw, attempt, getCachedPrivateReadUrl, enqueuePrivateReadUrls, getReadRuntime]);

  const refresh = useCallback(() => {
    if (!active) return;
    evictPrivateReadUrl(raw, getReadRuntime());
    setAttempt((current) => current + 1);
  }, [active, evictPrivateReadUrl, raw, getReadRuntime]);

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
