"use client";

import { isCanonicalStorageObjectUrl } from "../utils";
import { useCallback, useEffect, useMemo, useState } from "react";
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

/** The URL a resolve produced, tagged with what it resolved, so a stale answer is never shown. */
type Resolution = { raw: string; attempt: number; displayUrl: string };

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
  const { config, enqueuePrivateReadUrls, evictPrivateReadUrl } =
    useAssetStorage();
  const getReadRuntime = useStorageReadRuntime();
  const raw = rawUrl ?? "";
  const [attempt, setAttempt] = useState(0);
  const [resolution, setResolution] = useState<Resolution | null>(null);

  const needsResolve = useMemo(() => {
    if (
      raw.length === 0 ||
      raw.startsWith("data:") ||
      !raw.startsWith("http")
    ) {
      return false;
    }
    if (!config?.isEnabled || !config?.isPrivate) {
      return false;
    }
    return isCanonicalStorageObjectUrl(raw);
  }, [raw, config?.isEnabled, config?.isPrivate]);

  useEffect(() => {
    if (!enabled || !needsResolve) {
      return;
    }

    let cancelled = false;
    void enqueuePrivateReadUrls([raw], getReadRuntime()).then((batch) => {
      if (!cancelled) {
        setResolution({ raw, attempt, displayUrl: batch.get(raw) ?? "" });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, needsResolve, raw, attempt, enqueuePrivateReadUrls, getReadRuntime]);

  const refresh = useCallback(() => {
    if (!needsResolve) {
      return;
    }
    evictPrivateReadUrl(raw, getReadRuntime());
    setAttempt((current) => current + 1);
  }, [needsResolve, evictPrivateReadUrl, raw, getReadRuntime]);

  if (!enabled) {
    return { displayUrl: "", isResolving: true, refresh };
  }
  if (!needsResolve) {
    return { displayUrl: raw, isResolving: false, refresh };
  }
  if (resolution?.raw === raw && resolution.attempt === attempt) {
    return { displayUrl: resolution.displayUrl, isResolving: false, refresh };
  }
  return { displayUrl: "", isResolving: true, refresh };
}
