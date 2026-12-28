import { DEFAULT_RETURN_URL } from "./infrastructure/auth-constants";
import { DEFAULT_BASE_PATH, withBasePath } from "@/lib/hosting/base-path";

/**
 * Normalizes the return URL to a safe relative URL.
 * @param returnUrl - The return URL to normalize.
 * @returns The normalized return URL.
 */
function normalizeReturnUrl(returnUrl: string | undefined): string {
  const trimmed = returnUrl?.trim() || DEFAULT_RETURN_URL;
  return trimmed.startsWith("/") && isOwnAddress(trimmed)
    ? trimmed
    : DEFAULT_RETURN_URL;
}

/** Read the way a browser does: it takes a backslash for a slash and leaves out tabs. */
function isOwnAddress(path: string): boolean {
  const own = "https://hub.invalid";
  return URL.canParse(path, own) && new URL(path, own).origin === own;
}

/**
 * Builds a safe redirect URL for authentication.
 * @param returnUrl - The return URL to build the redirect URL from.
 * @param basePath - The base path to build the redirect URL from.
 * @returns The safe redirect URL.
 */
export function toAuthRedirectUrl(
  returnUrl: string | undefined,
  basePath = DEFAULT_BASE_PATH,
): string {
  const safeReturnUrl = normalizeReturnUrl(returnUrl);

  return withBasePath(safeReturnUrl, basePath);
}
