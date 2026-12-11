import { recaptchaConfig } from "../recaptcha-config";

// Declare grecaptcha on the Window interface for TypeScript
declare global {
  interface Window {
    grecaptcha: {
      ready: (callback: () => void) => void;
      execute: (
        siteKey: string,
        options: { action: string },
      ) => Promise<string>;
    };
  }
}

/** How long a respondent waits for a token before the submit fails and they can retry. */
export const RECAPTCHA_TOKEN_TIMEOUT_MS = 10_000;

/** The script load in flight: a retry after a timeout waits on it instead of adding a second tag. */
let pendingScript: Promise<void> | null = null;

/**
 * Loads the reCAPTCHA script into the document head.
 * @returns A promise that resolves when the script is loaded, and rejects when it fails to load.
 */
export const loadReCaptchaScript = (): Promise<void> => {
  if (typeof window !== "undefined" && window.grecaptcha) {
    return Promise.resolve();
  }

  pendingScript ??= appendScript().finally(() => {
    pendingScript = null;
  });
  return pendingScript;
};

function appendScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = recaptchaConfig.JS_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      // A retry appends a fresh tag; the failed one would only pile up in <head>.
      script.remove();
      reject(new Error("The reCAPTCHA script failed to load."));
    };
    document.head.appendChild(script);
  });
}

/**
 * Get the reCAPTCHA token for the given action.
 * @param action - The action to get the token for.
 * @returns The reCAPTCHA token. Rejects when the script fails to load, reCAPTCHA refuses or
 * throws, or no token arrives within {@link RECAPTCHA_TOKEN_TIMEOUT_MS}.
 */
export const getReCaptchaToken = (action: string): Promise<string> =>
  withTimeout(requestToken(action), RECAPTCHA_TOKEN_TIMEOUT_MS);

async function requestToken(action: string): Promise<string> {
  await loadReCaptchaScript();

  return new Promise((resolve, reject) => {
    window.grecaptcha.ready(() => {
      // `ready` calls back outside this executor; run `execute` in a chain so its throw rejects.
      Promise.resolve()
        .then(() =>
          window.grecaptcha.execute(recaptchaConfig.SITE_KEY, { action }),
        )
        .then(resolve, reject);
    });
  });
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("reCAPTCHA did not answer in time.")),
      timeoutMs,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
