import "server-only";
import { getEdatixApiUrl } from "@/lib/endatix-api/endatix-api";
import { reviewForRoute, reviewRouteSchema, type ReviewRoute } from "./review";

export function reviewApiBase() {
  const base = new URL(getEdatixApiUrl());
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
    throw new Error("A trusted HTTPS review API is required.");
  }
  return base.href.replace(/\/$/, "");
}

export function reviewApiUrl(route: ReviewRoute) {
  const { formId, reviewId } = reviewRouteSchema.parse(route);
  return `${reviewApiBase()}/forms/${formId}/draft/reviews/${reviewId}`;
}

export function reviewGet(url: string, accessToken: string) {
  return fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      "Cache-Control": "no-cache, no-store",
    },
    cache: "no-store",
    redirect: "error",
    credentials: "omit",
  });
}

export async function readDraftReview(route: ReviewRoute, accessToken: string) {
  try {
    const url = reviewApiUrl(route);
    const response = await reviewGet(url, accessToken);
    const review = response.ok ? reviewForRoute(await response.json(), route) : null;
    return { review, httpStatus: response.status };
  } catch {
    // Older or unavailable companions cannot provide a review; never fall back to the current draft.
    return { review: null, httpStatus: null };
  }
}
