import "server-only";

import { getApiConfig, getBrowserApiUrl } from "@/features/config/api-config";
import {
  getClientEndatixConfig,
  getSurveyLicenseKey,
} from "@/features/config/server";
import { readFlagSettings } from "@/lib/feature-flags/factories/flag-factory-provider";
import type { PlatformAdminSession } from "../types";
import type { EnvironmentAdminSummary, SecretPresence } from "./types";

export type { EnvironmentAdminSummary, SecretPresence } from "./types";

/**
 * Collapses a genuine secret to a presence flag. The value itself never leaves the server,
 * so a blank or whitespace-only env var reports as not configured.
 */
function secretPresence(value: string | undefined): SecretPresence {
  return { configured: Boolean(value?.trim()) };
}

/**
 * Resolves Hub environment settings for the admin Environment page.
 * Uses the same runtime projection as layouts (`getClientEndatixConfig`), except the
 * API address, which is the server's (`getApiConfig`): the client projection holds
 * the browser's. Base/prefix come with it when built from `ENDATIX_BASE_URL`.
 *
 * What is included is decided by where the value already goes, not by how secret it
 * sounds. The PostHog project token and the reCAPTCHA site key are members of
 * `ClientEndatixConfig`: this app serialises both into the HTML of every public form
 * page, so withholding them here hides nothing and only stops an operator confirming
 * which key is live. The SurveyJS licence never reaches a browser, so it stays a
 * presence flag.
 */
export async function getEnvironmentSettings(
  _session: PlatformAdminSession,
): Promise<EnvironmentAdminSummary> {
  const client = await getClientEndatixConfig();
  const apiConfig = getApiConfig();
  const apiConfigured = apiConfig !== null;

  return Object.freeze({
    api: Object.freeze({
      apiUrl: apiConfig?.apiUrl ?? "",
      apiConfigured,
      baseUrl: apiConfig?.baseUrl ?? null,
      prefix: apiConfig?.prefix ?? null,
      browserApiUrl: getBrowserApiUrl(),
    }),
    experimental: Object.freeze({
      extensionsEnabled: client.extensionsEnabled,
    }),
    debug: Object.freeze({
      isDebugMode: client.isDebugMode,
      nodeEnv: process.env.NODE_ENV ?? "unknown",
    }),
    analytics: Object.freeze({
      posthogProjectToken: client.posthogProjectToken,
      posthogHost: client.posthogHost,
      posthogUiHost: client.posthogUiHost,
    }),
    featureFlags: readFlagSettings(),
    recaptcha: Object.freeze({
      siteKey: client.recaptchaSiteKey,
    }),
    surveyJs: Object.freeze({
      license: secretPresence(getSurveyLicenseKey()),
    }),
  });
}
