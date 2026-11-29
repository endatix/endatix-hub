import "server-only";
import { getEdatixApiUrl } from "@/lib/endatix-api/endatix-api";
import { reviewForRoute, type ReviewRoute } from "./review";

export async function readDraftReview(route: ReviewRoute, accessToken: string) {
  try {
    const url = `${getEdatixApiUrl()}/forms/${route.formId}/draft/reviews/${route.reviewId}`;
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
