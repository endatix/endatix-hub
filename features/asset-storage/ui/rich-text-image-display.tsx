"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ClientStorageConfig } from "@endatix/storage-core";
import {
  PrivateReadUrlBatchQueue,
  runtimeBucketKey,
  SignedReadUrlCache,
} from "../application/read-url-queue";
import {
  fetchStorageReadUrls,
  type StorageReadRuntime,
} from "../infrastructure/fetch-storage-read-urls";
import { canonicalContentImage } from "../use-cases/view-protected-files/canonical-content-image";
import { useAssetStorage } from "./asset-storage.context";
import { useStorageReadRuntime } from "./use-storage-read-runtime";

/** String viewers, HTML questions, and the raw-HTML completed, completed-before and loading pages. */
const richText = [
  ".sv-string-viewer",
  ".sv-string-editor--html",
  ".sd-html",
  ".sd-completedpage",
  ".sd-completed-before-page",
  ".sd-body--loading",
].join(", ");
type ReadImage = (src: string) => Promise<string | null>;

function isDisplayImage(image: HTMLImageElement) {
  return image.closest(richText) && !image.closest(".ql-editor, [contenteditable=true]:focus");
}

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
    if (grant) grants.set(key, grant.url, grant.expiresOn);
    return grant?.url ?? null;
  };
}

// Not enrich-image-urls.ts: that one rewrites src through the cached `urls` resolver; this one asks for
// `richTextImages` grants (definition-checked) and restores canonical markup before the Creator edits it.
type Projection = { source: string; display?: string };

class DisplaySources {
  private readonly projections = new WeakMap<HTMLImageElement, Projection>();
  private active = true;

  constructor(
    private readonly config: ClientStorageConfig,
    private readonly read: ReadImage,
  ) {}

  async project(image: HTMLImageElement) {
    const src = this.sourceToProject(image);
    if (!src) return;
    const projection: Projection = { source: src };
    this.projections.set(image, projection);
    const signed = await this.read(src);
    if (!this.isCurrent(image, projection)) return;
    if (!signed) { this.projections.delete(image); return; }
    projection.display = signed;
    image.src = signed;
  }

  private sourceToProject(image: HTMLImageElement): string | null {
    if (!this.active || !isDisplayImage(image)) return null;
    const src = canonicalContentImage(image.getAttribute("src") ?? "", this.config);
    const previous = this.projections.get(image);
    return src && !(previous?.source === src && !previous.display) ? src : null;
  }

  private isCurrent(image: HTMLImageElement, projection: Projection) {
    return this.active && this.projections.get(image) === projection && image.getAttribute("src") === projection.source;
  }

  /** Creator reads innerHTML on focus. Restore its canonical markup first. */
  restore(root: Element) {
    for (const image of root.querySelectorAll("img")) {
      const projected = this.projections.get(image);
      if (projected && projected.display === image.getAttribute("src")) image.src = projected.source;
      this.projections.delete(image);
    }
  }

  stop(container: Element) {
    this.active = false;
    this.restore(container);
  }
}

function scan(node: Node, display: DisplaySources) {
  if (node instanceof HTMLImageElement) void display.project(node);
  else if (node instanceof Element) {
    node
      .querySelectorAll("img")
      .forEach((image) => void display.project(image));
  }
}

function observeImages(container: Element, display: DisplaySources) {
  const observer = new MutationObserver((changes) =>
    changes.forEach((change) => {
      if (change.type === "attributes") scan(change.target, display);
      else change.addedNodes.forEach((node) => scan(node, display));
    }),
  );
  observer.observe(container, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src"],
  });
  scan(container, display);
  return observer;
}

function isInlineEditor(target: EventTarget | null): target is Element {
  return target instanceof Element && target.matches("[contenteditable=true]");
}

function hasFocusWithin(editor: Element) {
  return editor.contains(document.activeElement);
}

/** Restore on focus so Creator edits canonical markup; project again a task after blur, once Creator has saved it. */
function bindInlineEditors(container: Element, display: DisplaySources) {
  const onFocus = (event: Event) => {
    if (isInlineEditor(event.target)) display.restore(event.target);
  };
  const onFocusOut = (event: Event) => {
    const editor = event.target;
    if (!isInlineEditor(editor)) return;
    setTimeout(() => {
      if (!hasFocusWithin(editor)) scan(editor, display);
    }, 0);
  };
  container.addEventListener("focus", onFocus, true);
  container.addEventListener("focusout", onFocusOut, true);
  return () => {
    container.removeEventListener("focus", onFocus, true);
    container.removeEventListener("focusout", onFocusOut, true);
  };
}

function bindRichTextImages(container: Element, display: DisplaySources) {
  const observer = observeImages(container, display);
  const unbindEditors = bindInlineEditors(container, display);
  return () => {
    observer.disconnect();
    unbindEditors();
    display.stop(container);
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
    return bindRichTextImages(
      root.current,
      new DisplaySources(config, readImages(runtime, grants)),
    );
  }, [config, runtime, grants]);
  return (
    <div ref={root} style={{ display: "contents" }}>
      {children}
    </div>
  );
}
