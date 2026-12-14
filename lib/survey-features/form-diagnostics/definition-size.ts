import { getUtf8ByteLength } from "@/lib/utils/string-utils";
import type { ImageReview } from "./embedded-images";

// Representative unsigned content URL. Hosts, owner IDs and generated file names vary.
export const ESTIMATED_LINK_BYTES = 96;

export function estimatedImageSavings(review: ImageReview) {
  return review.eligible.reduce((bytes, { span }) =>
    bytes + getUtf8ByteLength(JSON.stringify(span.source)) - 2 - ESTIMATED_LINK_BYTES, 0);
}

export function sizeChange(before: number, after: number) {
  const delta = before - after;
  return { before, after, delta, percent: before ? Math.abs(delta) * 100 / before : 0 };
}
