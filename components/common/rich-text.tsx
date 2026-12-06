"use client";

import {
  applyImagePass,
  type RenderedImagePass,
} from "@/lib/survey-features/rich-text/rendered-image-pass";
import { RICH_TEXT_DISPLAY_ATTRIBUTE } from "@/lib/survey-features/rich-text/rich-text-surfaces";
import { cn } from "@/lib/utils";
import { htmlSanitizer } from "@/lib/utils/html-sanitizer";
import {
  EMPTY_IMAGE_SOURCE_POLICY,
  type ImageSourcePolicy,
} from "@/lib/utils/image-source-policy";
import { sanitizeInlineRichHtml } from "@/lib/utils/inline-rich-html";
import { createContext, useContext, useMemo } from "react";

const ImageSourcePolicyContext = createContext<ImageSourcePolicy>(
  EMPTY_IMAGE_SOURCE_POLICY,
);

const ImagePassContext = createContext<RenderedImagePass | null>(null);

/**
 * Runs `pass` on each image of every `RichText` below it, on the sanitized markup before the
 * browser sees it, so a pass that holds an image's source back is never too late. `pass` must
 * be stable (memoized) and deterministic: every `RichText` below rewrites its markup when it
 * changes. The pass parses markup with the DOM, so its `RichText` must render only on the
 * client (after mount): on the server it throws, and skipping it there would ship the source.
 */
export function RichTextImagePass({
  pass,
  children,
}: Readonly<{ pass: RenderedImagePass; children: React.ReactNode }>) {
  return <ImagePassContext.Provider value={pass}>{children}</ImagePassContext.Provider>;
}

interface RichTextImagePolicyProps {
  /** Hosts images may load from, computed on the server (`lib/hosting`). */
  allowedHosts: readonly string[];
  /** The Hub's own origin; never an image source. */
  ownOrigin?: string;
  children: React.ReactNode;
}

/**
 * Gives every `RichText` below it the image hosts it may load from. Without a
 * provider no remote image loads: each one shows as a link to its host.
 */
export function RichTextImagePolicy({
  allowedHosts,
  ownOrigin,
  children,
}: Readonly<RichTextImagePolicyProps>) {
  const policy = useMemo(
    () => ({ allowedHosts, ownOrigin }),
    [allowedHosts, ownOrigin],
  );
  return (
    <ImageSourcePolicyContext.Provider value={policy}>
      {children}
    </ImageSourcePolicyContext.Provider>
  );
}

interface RichTextProps extends Omit<
  React.HTMLAttributes<HTMLElement>,
  "children" | "dangerouslySetInnerHTML"
> {
  /** Author HTML: a question title, a choice label or a piped value. */
  html: string;
  /** Text to show when the sanitized HTML shows nothing, such as an image Hub will not load. */
  fallback?: string;
}

/**
 * Renders author-written inline HTML (formatting, links and https images) the
 * one way Hub allows: through `sanitizeInlineRichHtml` and the image policy
 * from `RichTextImagePolicy`. Images are
 * lazy-loaded and sized here (aspect kept, at most 40px high and 160px wide);
 * the preset drops every author size, so text keeps its line.
 *
 * Its images sit under `data-rich-text`, so `RichTextImageDisplay` shows a
 * private stored image through a signed read; its `RichTextImagePass` holds the
 * image's source back until then.
 *
 * For a grid cell, the table of contents or an export, use
 * `htmlSanitizer.toPlainText` (a choice label: `choiceLabelText`) instead:
 * those contexts show no markup.
 */
export function RichText(props: Readonly<RichTextProps>) {
  const { html, fallback, ...spanProps } = props;
  const { sanitized, isEmpty } = useInlineRichHtml(html);
  if (fallback && isEmpty) {
    return <span {...spanProps}>{fallback}</span>;
  }
  return <SanitizedHtml {...spanProps} sanitized={sanitized} />;
}

type SpanProps = Omit<RichTextProps, "html" | "fallback">;

function SanitizedHtml({
  sanitized,
  className,
  ...props
}: Readonly<SpanProps & { sanitized: string }>) {
  return (
    <span
      className={cn(RICH_TEXT_CLASSES, className)}
      {...DISPLAY_MARKER}
      dangerouslySetInnerHTML={{ __html: sanitized }}
      {...props}
    />
  );
}

const RICH_TEXT_CLASSES =
  "[&_a]:mx-1 [&_a]:underline [&_a]:underline-offset-2 [&_img]:inline-block [&_img]:h-auto [&_img]:max-h-10 [&_img]:w-auto [&_img]:max-w-40 [&_img]:align-middle";

const DISPLAY_MARKER = { [RICH_TEXT_DISPLAY_ATTRIBUTE]: "" };

function useInlineRichHtml(html: string) {
  const policy = useContext(ImageSourcePolicyContext);
  const pass = useContext(ImagePassContext);
  return useMemo(() => {
    const sanitized = sanitizeInlineRichHtml(html, policy);
    return {
      sanitized: pass ? applyImagePass(sanitized, pass) : sanitized,
      isEmpty: !showsContent(sanitized),
    };
  }, [html, policy, pass]);
}

function showsContent(sanitized: string): boolean {
  return (
    sanitized.includes("<img") ||
    htmlSanitizer.toPlainText(sanitized).trim().length > 0
  );
}
