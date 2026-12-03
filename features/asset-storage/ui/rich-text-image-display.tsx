"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  PrivateReadUrlBatchQueue,
  runtimeBucketKey,
  SignedReadUrlCache,
} from "../application/read-url-queue";
import {
  fetchStorageReadUrls,
  type StorageReadRuntime,
} from "../infrastructure/fetch-storage-read-urls";
import {
  bindRichTextImages,
  type ReadImage,
} from "../use-cases/view-protected-files/project-rich-text-images";
import { useAssetStorage } from "./asset-storage.context";
import { useStorageReadRuntime } from "./use-storage-read-runtime";

/** Grants are keyed by runtime, so another form, submission or token never reuses one. */
function readImages(
  runtime: () => StorageReadRuntime | null,
  grants: SignedReadUrlCache,
): ReadImage {
  const queue = new PrivateReadUrlBatchQueue({
    onBatchResolved() {},
    fetchBatch: (urls, scope) => fetchStorageReadUrls(urls, scope, "rich-text"),
  });
  return async (src) => {
    const scope = runtime();
    const key = `${runtimeBucketKey(scope)}\n${src}`;
    const cached = grants.get(key);
    if (cached) return cached;
    const grant = (await queue.enqueueGrants([src], scope)).get(src) ?? null;
    if (grant) grants.set(key, grant);
    return grant?.url ?? null;
  };
}

export function RichTextImageDisplay({
  children,
}: Readonly<{ children: ReactNode }>) {
  const root = useRef<HTMLDivElement>(null);
  const { config } = useAssetStorage();
  const runtime = useStorageReadRuntime();
  const [grants] = useState(() => new SignedReadUrlCache());
  useEffect(() => {
    if (!root.current || !config?.isPrivate || !config.isEnabled) return;
    return bindRichTextImages(root.current, config, readImages(runtime, grants));
  }, [config, runtime, grants]);
  return (
    <div ref={root} style={{ display: "contents" }}>
      {children}
    </div>
  );
}
