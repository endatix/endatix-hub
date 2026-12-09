const SENSITIVE_ATTRIBUTE_KEY =
  /(authorization|cookie|token|secret|password|api[-_ ]?key|connection[-_ ]?string)/i;

/**
 * Query params whose value is a credential: Azure SAS and S3 / GCS presigned
 * signatures, invite and reset tokens, OAuth / OIDC codes and tokens, and list
 * searches (`search`, which can be part of a participant's email). Non-secret
 * SAS fields (`sv`, `se`, `sp`, …) stay readable for diagnosis. Matches at the
 * start of a bare query string (`url.query` has no leading `?`) as well as after
 * `?` / `&` inside a URL or message.
 */
/** Names only. A single alternation literal trips Sonar S5843 (complexity 20). */
const SENSITIVE_QUERY_NAMES = [
  "sig",
  "signature",
  "token",
  "access_token",
  "id_token",
  "id_token_hint",
  "refresh_token",
  "code",
  "resetcode",
  "client_secret",
  "password",
  "api_key",
  "apikey",
  "search",
  "x-amz-signature",
  "x-amz-credential",
  "x-amz-security-token",
  "x-goog-signature",
  "x-goog-credential",
] as const;

const SENSITIVE_QUERY_PARAM = new RegExp(
  String.raw`((?:^|[?&])(?:${SENSITIVE_QUERY_NAMES.join("|")})=)[^&#\s"'<>]*`,
  "gi",
);

export const REDACTED = "[REDACTED]";

const PATH_SEGMENT = String.raw`[^/?#\s"'<>\\\x60(),]+`;

/**
 * Credentials the Hub and the API carry in a URL path: the segment after
 * `by-token` / `by-access-token`, the token of `links/{token}/redeem` and the
 * token of a personalized link `/share/{formId}/a/{token}`. A segment that is
 * already masked or a route template (`[token]`) starts with `[` and is kept.
 */
const SENSITIVE_PATH_SEGMENTS = [
  new RegExp(
    String.raw`(/(?:by-access-token|by-token)/)(?!\[)${PATH_SEGMENT}`,
    "gi",
  ),
  new RegExp(
    String.raw`(/links/)(?!\[)(?!preview(?:[/?#\s"'<>]|$))${PATH_SEGMENT}(?=/redeem)`,
    "gi",
  ),
  new RegExp(
    String.raw`(/share/${PATH_SEGMENT}/a/)(?!\[)${PATH_SEGMENT}`,
    "gi",
  ),
];

/**
 * Booleans and numbers under a credential-like key (`hasToken: true`,
 * `tokenCount: 2`) are diagnostics, not secrets, so they keep their value and type.
 */
function isRedactableValue(value: unknown): boolean {
  return typeof value !== "boolean" && typeof value !== "number";
}

/** Credential-like keys become `[REDACTED]` on every log destination. */
export function redactSensitiveAttributes<T>(
  attributes: Readonly<Record<string, T>>,
): Record<string, T | typeof REDACTED> {
  return Object.fromEntries(
    Object.entries(attributes).map(([key, value]) => [
      key,
      SENSITIVE_ATTRIBUTE_KEY.test(key) && isRedactableValue(value)
        ? REDACTED
        : value,
    ]),
  );
}

/** Replaces credential query-param values and credential path segments inside URLs, query strings and messages. */
export function redactSensitiveText(value: string): string {
  return SENSITIVE_PATH_SEGMENTS.reduce(
    (text, segment) => text.replace(segment, `$1${REDACTED}`),
    value.replace(SENSITIVE_QUERY_PARAM, `$1${REDACTED}`),
  );
}

function isPlainObject(value: object): boolean {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Applies {@link redactSensitiveText} to every string inside plain objects and
 * arrays (keys included). Other values, and a repeated reference, are kept as is.
 */
export function redactSensitiveTextDeep<T>(
  value: T,
  seen = new WeakSet<object>(),
): T {
  if (typeof value === "string") return redactSensitiveText(value) as T;
  if (!value || typeof value !== "object" || seen.has(value)) return value;
  if (!Array.isArray(value) && !isPlainObject(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveTextDeep(item, seen)) as T;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      redactSensitiveText(key),
      redactSensitiveTextDeep(item, seen),
    ]),
  ) as T;
}
