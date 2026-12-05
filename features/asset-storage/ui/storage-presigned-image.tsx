"use client";

import type { CSSProperties, ImgHTMLAttributes } from "react";
import { usePrivateStorageDisplayUrl } from "./use-resolved-private-storage-url";

export type StoragePresignedImageProps = ImgHTMLAttributes<HTMLImageElement> & {
  src: string;
};

/** The pending placeholder keeps the image's width and height, so nothing moves when it arrives. */
function pendingStyle({
  width,
  height,
  style,
}: StoragePresignedImageProps): CSSProperties {
  return {
    width,
    height,
    ...style,
    display: "inline-block",
    verticalAlign: "top",
    minHeight: "1.5rem",
    minWidth: "1.5rem",
  };
}

/**
 * Renders storage images without ever assigning an unsigned blob URL to {@code src}.
 * Resolves presigned GET URLs via cache + POST read-urls (per-object, Azure or S3).
 */
export function StoragePresignedImage({
  src,
  alt = "",
  className,
  style,
  ...rest
}: Readonly<StoragePresignedImageProps>) {
  const { displayUrl, isResolving } = usePrivateStorageDisplayUrl(src);

  if (isResolving || displayUrl.length === 0) {
    return (
      <span
        className={className}
        style={pendingStyle({ src, style, ...rest })}
        aria-hidden
        data-storage-presign-pending="true"
      />
    );
  }

  return (
    <img
      src={displayUrl}
      alt={alt}
      className={className}
      style={style}
      data-storage-presign-managed="true"
      {...rest}
    />
  );
}
