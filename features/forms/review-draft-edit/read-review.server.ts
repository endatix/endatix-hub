import "server-only";
import { getEdatixApiUrl } from "@/lib/endatix-api/endatix-api";
import { reviewForRoute, reviewRouteSchema, type ReviewRoute } from "./review";

export function reviewApiUrl(route: ReviewRoute) {
  const { formId, reviewId } = reviewRouteSchema.parse(route);
  const base = new URL(getEdatixApiUrl());
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
    throw new Error("A trusted HTTPS review API is required.");
  }
  base.pathname = `${base.pathname.replace(/\/$/, "")}/forms/${formId}/draft/reviews/${reviewId}`;
  return base.href;
}

export async function readDraftReview(route: ReviewRoute, accessToken: string) {
  try {
    const url = reviewApiUrl(route);
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
    });
    if (!response.ok) return null;
    return reviewForRoute(await response.json(), route);
  } catch {
    // Older or unavailable companions cannot provide a review; never fall back to the current draft.
    return null;
  }
}
