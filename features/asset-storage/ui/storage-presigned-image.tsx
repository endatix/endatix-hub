"use client";

import type { ImgHTMLAttributes } from "react";
import { usePrivateStorageDisplayUrl } from "./use-resolved-private-storage-url";

export type StoragePresignedImageProps = ImgHTMLAttributes<HTMLImageElement> & {
  src: string;
};

/** The image element's attributes while its grant is pending, and once it has a display URL. */
function stateProps(
  displayUrl: string | null,
  {
    alt = "",
    onLoad,
    onError,
  }: Pick<StoragePresignedImageProps, "alt" | "onLoad" | "onError">,
) {
  return displayUrl
    ? {
        alt,
        src: displayUrl,
        onLoad,
        onError,
        "data-storage-presign-managed": "true",
      }
    : { alt: "", "aria-hidden": true, "data-storage-presign-pending": "true" };
}

/** A placeholder for an image whose size is not known. */
function PendingSpan({
  className,
  style,
}: Readonly<Pick<StoragePresignedImageProps, "className" | "style">>) {
  return (
    <span
      className={className}
      style={{
        ...style,
        display: "inline-block",
        minHeight: "1.5rem",
        minWidth: "1.5rem",
      }}
      aria-hidden
      data-storage-presign-pending="true"
    />
  );
}

/**
 * Renders storage images without ever assigning an unsigned blob URL to {@code src}.
 * Resolves presigned GET URLs via cache + POST read-urls (per-object, Azure or S3).
 * An image with a width and height waits as the same element without a src, so the browser
 * reserves exactly its final box and nothing moves when the URL arrives.
 */
export function StoragePresignedImage({
  src,
  alt,
  className,
  style,
  onLoad,
  onError,
  ...rest
}: Readonly<StoragePresignedImageProps>) {
  const { displayUrl, isResolving } = usePrivateStorageDisplayUrl(src);
  const shown = isResolving ? null : displayUrl || null;
  const state = stateProps(shown, { alt, onLoad, onError });
  if (!shown && (rest.width === undefined || rest.height === undefined)) {
    return <PendingSpan className={className} style={style} />;
  }

  return (
    <img
      {...rest}
      className={className}
      style={style}
      {...state}
      alt={state.alt}
    />
  );
}
