import { containsOAuthConsentRoute } from "@/lib/routes/oauth-consent-routes";

// A path can appear in a span name, an absolute URL, or a sign-in returnUrl.
// Match the collection too: preparing a review already identifies its form.
const reviewPath = /\/forms\/[^/?#&\s"'<>]+\/(draft-reviews|draft\/reviews)(?=$|[/?#&\s"'<>])(?:\/([^/?#&\s"'<>]+))?/gi;

function routeTemplate(_: string, route: string, handle?: string) {
  return `/forms/[formId]/${route}${handle ? "/[reviewId]" : ""}`;
}

function redactEncodedLocation(fragment: string): string {
  // Inspect percent escapes even when an unrelated escape is malformed.
  // Never return decoded user text: only the static route classification.
  const decoded = fragment.replace(/%(?:25)*([\da-f]{2})/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  const [match] = decoded.matchAll(reviewPath);
  return match ? encodeURIComponent(routeTemplate(match[0], match[1], match[2])) : fragment;
}

export function redactReviewPaths(text: string): string {
  if (containsOAuthConsentRoute(text)) return "[redacted]";
  const raw = text.replace(reviewPath, routeTemplate);
  if (!raw.includes("%")) return raw;
  return raw.replace(/[^?&#=\s"'<>]+/g, fragment =>
    fragment.includes("%") ? redactEncodedLocation(fragment) : fragment,
  );
}
