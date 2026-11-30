import type { CaptureResult } from "posthog-js";
import { containsOAuthConsentRoute } from "@/lib/routes/oauth-consent-routes";

/** The token segment of a personalized link, `/share/{formId}/a/{token}` (any base path). */
const LINK_TOKEN = /(\/share\/[^/?#\s"']+\/a\/)[^/?#\s"'&]+/g;
/** An access-token query parameter, `?token=<JWT>` on `/share/{formId}`. */
const TOKEN_PARAM = /(^|[?&])token=[^&#\s"']*/g;
const HAS_TOKEN_PARAM = /(^|[?&])token=/;

// Sign-in carries a percent-encoded return path; referrers may encode that URL again.
const REVIEW_PATH = /\/draft-reviews\//i;
export function containsPrivateConsentPath(value?: string): boolean {
  if (value && containsOAuthConsentRoute(value)) return true;
  if (!value || !value.includes("%")) return REVIEW_PATH.test(value ?? "");
  // Decode only for detection. A malformed escape elsewhere must not defeat redaction.
  const decoded = value.replace(/%(?:25)*([\da-f]{2})/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return REVIEW_PATH.test(decoded);
}

function dropTokenParam(value: string): string {
  if (!HAS_TOKEN_PARAM.test(value)) return value;
  return value
    .replace(TOKEN_PARAM, "$1")
    .replace(/\?&+/g, "?")
    .replace(/&&+/g, "&")
    .replace(/[?&](?=#|$|[\s"'])/g, "")
    .replace(/^&/, "");
}

/**
 * Removes the credentials a share URL can carry: the personalized link's token becomes
 * `[redacted]` and a `token` query parameter is dropped. Other text is left as it is.
 */
export function redactLinkTokens(value: string): string {
  if (containsPrivateConsentPath(value)) return "[redacted]";
  return dropTokenParam(value.replace(LINK_TOKEN, "$1[redacted]"));
}

function redactDeep(value: unknown): unknown {
  if (typeof value === "string") return redactLinkTokens(value);
  if (Array.isArray(value)) return value.map((item) => redactDeep(item));
  if (value && typeof value === "object" && value.constructor === Object) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redactDeep(item)]),
    );
  }
  return value;
}

/**
 * PostHog `before_send`: every string in the event, which covers `$current_url`, `$pathname`,
 * `$referrer`, the `$initial_*` person properties, autocapture and the session recording's
 * `$snapshot_data` (posthog-js sends recordings through `capture` too).
 */
export function redactLinkTokensInEvent(
  event: CaptureResult | null,
): CaptureResult | null {
  return event ? (redactDeep(event) as CaptureResult) : event;
}

/** posthog-js keeps these from the first page in its persistence and sends them with `/flags`. */
const STORED_URL_PROPERTIES = [
  "$initial_person_info",
  "$client_session_props",
  "$initial_referrer_info",
  "$initial_campaign_params",
  "$initial_current_url",
  "$initial_pathname",
  "$initial_referrer",
  "$referrer",
];

type StoredProperties = {
  get_property: (key: string) => unknown;
  register: (properties: Record<string, unknown>) => void;
  getSessionProperty: (key: string) => unknown;
  register_for_session: (properties: Record<string, unknown>) => void;
};

/**
 * Rewrites the URLs posthog-js stored from the first page. `before_send` never sees the `/flags`
 * request, which sends them as person properties, so they are cleaned where they are kept.
 */
export function redactStoredLinkTokens(posthog: StoredProperties): void {
  cleanProperties(key => posthog.get_property(key), props => posthog.register(props));
  cleanProperties(key => posthog.getSessionProperty(key), props => posthog.register_for_session(props));
}

function cleanProperties(get: StoredProperties["get_property"], register: StoredProperties["register"]) {
  const changed: Record<string, unknown> = {};
  for (const key of STORED_URL_PROPERTIES) {
    const value = get(key);
    if (value === undefined) continue;
    const redacted = redactDeep(value);
    if (JSON.stringify(redacted) !== JSON.stringify(value))
      changed[key] = redacted;
  }
  if (Object.keys(changed).length > 0) register(changed);
}
