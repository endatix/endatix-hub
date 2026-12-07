/**
 * Browser-safe Endatix settings. Public, non-secret values only — no storage keys,
 * no auth secrets. Safe to send to the client.
 *
 * Every field here is resolved at REQUEST time, never inlined at build time. That is the
 * point of this module: a value baked into the client bundle can only be changed by
 * rebuilding and redeploying the image, which breaks promote-the-same-artifact releases.
 *
 * Licence keys in particular must always be replaceable at runtime — swapping one should be
 * a config change, never a rebuild. That is a standing rule for any licence this project
 * carries, not a property of one vendor's terms.
 *
 * React trees read this via {@link EndatixConfigProvider}. Non-React SurveyJS fetchers and
 * isomorphic modules read {@link getIsomorphicEndatixConfig}.
 */

import { withBasePath } from "../../lib/hosting/base-path";
import { trimTrailingSlashes } from "../../lib/utils/url-utils";

export interface ClientEndatixConfig {
  readonly apiBaseUrl: string;
  readonly extensionsEnabled: boolean;
  readonly recaptchaSiteKey: string;
  readonly posthogProjectToken: string;
  readonly posthogHost: string;
  readonly posthogUiHost: string;
  readonly isDebugMode: boolean;
  readonly submitterPrimaryFilterLabel: string;
  readonly submitterGridProfileFields: string;
  /** "Powered by Endatix" line on public status pages (DESIGN.md §6). */
  readonly showPoweredBy: boolean;
}

/** Secrets that must never be added to the browser projection type. */
type ForbiddenClientConfigKeys =
  | "surveyLicenseKey"
  | "sessionSecret"
  | "authSecret"
  | "keycloakClientSecret"
  | "posthogSecretKey";

/**
 * Compile-time guard. Type-only, so it emits no runtime code: the default type argument
 * is checked against its `never` constraint, and adding any {@link ForbiddenClientConfigKeys}
 * member to {@link ClientEndatixConfig} makes that default non-`never` and fails the build.
 */
export type AssertNoSecretsInClientConfig<
  TForbidden extends never = Extract<
    ForbiddenClientConfigKeys,
    keyof ClientEndatixConfig
  >,
> = TForbidden;

export const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";
export const DEFAULT_POSTHOG_INGEST_PATH = "/ingest";

/**
 * posthog-node needs a real origin, so a same-origin rewrite path (`/ingest`) or a blank
 * value falls back to the default host rather than being passed through.
 */
export function resolvePostHogNodeHost(host: string): string {
  const normalized = trimTrailingSlashes(host);
  try {
    return ["http:", "https:"].includes(new URL(normalized).protocol)
      ? normalized
      : DEFAULT_POSTHOG_HOST;
  } catch {
    return DEFAULT_POSTHOG_HOST;
  }
}

/**
 * posthog-js prefers Hub's same-origin `/ingest` rewrite so ad blockers do not drop events.
 * That rewrite has a fixed destination baked in at build (`next.config.ts`), so it can only
 * stand in for {@link DEFAULT_POSTHOG_HOST}: any other host — an EU project, a self-hosted
 * instance — must be called directly, or its events would land in the wrong region.
 */
export function resolvePostHogBrowserHost(host: string): string {
  const normalized = trimTrailingSlashes(host);
  return normalized && normalized !== DEFAULT_POSTHOG_HOST
    ? normalized
    : withBasePath(DEFAULT_POSTHOG_INGEST_PATH);
}

export const DEFAULT_SUBMITTER_PRIMARY_FILTER_LABEL = "Submitter";

export const EMPTY_CLIENT_ENDATIX_CONFIG: ClientEndatixConfig = Object.freeze({
  apiBaseUrl: "",
  extensionsEnabled: false,
  recaptchaSiteKey: "",
  posthogProjectToken: "",
  posthogHost: DEFAULT_POSTHOG_HOST,
  posthogUiHost: "",
  isDebugMode: false,
  submitterPrimaryFilterLabel: DEFAULT_SUBMITTER_PRIMARY_FILTER_LABEL,
  submitterGridProfileFields: "",
  showPoweredBy: true,
});

let browserConfig: ClientEndatixConfig = EMPTY_CLIENT_ENDATIX_CONFIG;

/**
 * Picks only the public fields so a wider server object cannot leak into the client.
 */
export function toClientEndatixConfig(
  value: ClientEndatixConfig,
): ClientEndatixConfig {
  return Object.freeze({
    apiBaseUrl: value.apiBaseUrl ?? "",
    extensionsEnabled: value.extensionsEnabled === true,
    recaptchaSiteKey: value.recaptchaSiteKey ?? "",
    posthogProjectToken: value.posthogProjectToken ?? "",
    posthogHost: value.posthogHost || DEFAULT_POSTHOG_HOST,
    posthogUiHost: value.posthogUiHost ?? "",
    isDebugMode: value.isDebugMode === true,
    // Defaulted, not passed through: a partial or legacy object would otherwise yield
    // undefined here, and `submitterGridProfileFields.split(",")` would throw.
    submitterPrimaryFilterLabel:
      value.submitterPrimaryFilterLabel ||
      DEFAULT_SUBMITTER_PRIMARY_FILTER_LABEL,
    submitterGridProfileFields: value.submitterGridProfileFields ?? "",
    // Opt-out: only an explicit `false` hides it, so a partial object keeps the default.
    showPoweredBy: value.showPoweredBy !== false,
  });
}

/** First non-empty value, after trimming. `undefined` and blank strings are skipped. */
function firstNonEmpty(...values: (string | undefined)[]): string {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) {
      return trimmed;
    }
  }
  return "";
}

/**
 * The env-derived half of {@link ClientEndatixConfig}. Excludes `apiBaseUrl` and
 * `extensionsEnabled`, which are resolved from the API/experimental config rather than read
 * straight from the environment, so no caller can pick them up from an accessor that cannot
 * produce them.
 */
export type PublicEndatixEnvConfig = Omit<
  ClientEndatixConfig,
  "apiBaseUrl" | "extensionsEnabled"
>;

/**
 * The public slice of the runtime environment.
 *
 * Runtime names only (`ENDATIX_*` for Endatix product, plus owner stems like
 * `POSTHOG_PROJECT_TOKEN` / `POSTHOG_HOST` / `POSTHOG_UI_HOST`). This module is
 * imported by client components, and Next inlines any `NEXT_PUBLIC_`-prefixed env literal
 * it finds in a client-reachable module at build time — so the deprecated names live in
 * `legacy-public-env.server.ts`, which no client component imports. At Node boot,
 * `applyLegacyPublicEnv()` folds them into current names once; every consumer then reads
 * only those names (including SSR of `getIsomorphicEndatixConfig`).
 *
 * Non-`NEXT_PUBLIC_` reads are safe here: Next does not inline them, so in the browser they
 * simply resolve to `undefined` and the hydrated projection supplies the value instead.
 */
export function readPublicEndatixEnv(): PublicEndatixEnvConfig {
  const debugOverride = firstNonEmpty(process.env.ENDATIX_IS_DEBUG_MODE);

  return {
    recaptchaSiteKey: firstNonEmpty(process.env.ENDATIX_RECAPTCHA_SITE_KEY),
    posthogProjectToken: firstNonEmpty(process.env.POSTHOG_PROJECT_TOKEN),
    posthogHost:
      firstNonEmpty(process.env.POSTHOG_HOST) || DEFAULT_POSTHOG_HOST,
    posthogUiHost: firstNonEmpty(process.env.POSTHOG_UI_HOST),
    // Explicit override wins; otherwise debug follows the development build.
    isDebugMode: debugOverride
      ? debugOverride === "true"
      : process.env.NODE_ENV === "development",
    submitterPrimaryFilterLabel:
      firstNonEmpty(process.env.ENDATIX_SUBMITTER_PRIMARY_FILTER_LABEL) ||
      DEFAULT_SUBMITTER_PRIMARY_FILTER_LABEL,
    submitterGridProfileFields: firstNonEmpty(
      process.env.ENDATIX_SUBMITTER_GRID_PROFILE_FIELDS,
    ),
    showPoweredBy:
      firstNonEmpty(process.env.ENDATIX_SHOW_POWERED_BY).toLowerCase() !==
      "false",
  };
}

/**
 * Last hydrated client projection. Used by SurveyJS event handlers that are not React.
 */
export function getBrowserEndatixConfig(): ClientEndatixConfig {
  return browserConfig;
}

/**
 * Same values on both sides of the boundary, for modules that run in either.
 *
 * In the browser this is the projection {@link EndatixConfigProvider} hydrated during
 * render. On the server it is a direct runtime `process.env` read — deliberately not the
 * module-level `browserConfig`, which SSR of a client component would otherwise share
 * across requests.
 *
 * The return type stops at {@link PublicEndatixEnvConfig} on purpose: the server path has no
 * `apiBaseUrl`/`extensionsEnabled` to give, and handing back placeholders would hydrate a
 * component with values that differ from the ones it server-rendered. Server callers that
 * need those use `getClientEndatixConfig()` from `@/features/config/server`; browser-only
 * callers use {@link getBrowserEndatixConfig}.
 */
export function getIsomorphicEndatixConfig(): PublicEndatixEnvConfig {
  if (typeof window !== "undefined") {
    return browserConfig;
  }
  return readPublicEndatixEnv();
}

/** Called from {@link EndatixConfigProvider} during render (before children). */
export function hydrateBrowserEndatixConfig(config: ClientEndatixConfig): void {
  browserConfig = config;
}

/** Clears the hydrated browser projection between tests. */
export function resetBrowserEndatixConfigForTests(): void {
  browserConfig = EMPTY_CLIENT_ENDATIX_CONFIG;
}
