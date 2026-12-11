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

/** The script load in flight: a retry waits on it instead of adding a second tag. */
type PendingScript = { script: HTMLScriptElement; loaded: Promise<void> };
let pendingScript: PendingScript | null = null;

/** Loaded means usable: blockers answer with an empty script or stub `window.grecaptcha = {}`. */
function isReCaptchaLoaded(): boolean {
  const api = window.grecaptcha as Partial<Window["grecaptcha"]> | undefined;
  return typeof api?.ready === "function" && typeof api?.execute === "function";
}

/**
 * Loads the reCAPTCHA script into the document head.
 * @returns A promise that resolves when the reCAPTCHA API is usable, and rejects when the script
 * fails to load or loads without it.
 */
export const loadReCaptchaScript = (): Promise<void> => {
  if (isReCaptchaLoaded()) {
    return Promise.resolve();
  }

  pendingScript ??= appendScript();
  return pendingScript.loaded;
};

function appendScript(): PendingScript {
  const script = document.createElement("script");
  script.src = recaptchaConfig.JS_URL;
  script.async = true;
  script.defer = true;
  const pending: PendingScript = {
    script,
    loaded: settleScript(script).finally(() => {
      if (pendingScript === pending) pendingScript = null;
    }),
  };
  document.head.appendChild(script);
  return pending;
}

function settleScript(script: HTMLScriptElement): Promise<void> {
  return new Promise((resolve, reject) => {
    // A retry appends a fresh tag; a failed one would only pile up in <head>.
    const fail = (message: string) => {
      script.remove();
      reject(new Error(message));
    };
    script.onload = () =>
      isReCaptchaLoaded()
        ? resolve()
        : fail("The reCAPTCHA script loaded without the reCAPTCHA API.");
    script.onerror = () => fail("The reCAPTCHA script failed to load.");
  });
}

/** Drops a load that never settled, so the next attempt starts a fresh one. */
function abandonPendingScript(): void {
  pendingScript?.script.remove();
  pendingScript = null;
}

/**
 * Get the reCAPTCHA token for the given action.
 * @param action - The action to get the token for.
 * @returns The reCAPTCHA token. Rejects when the script fails to load, reCAPTCHA refuses or
 * throws, or no token arrives within {@link RECAPTCHA_TOKEN_TIMEOUT_MS}.
 */
export const getReCaptchaToken = (action: string): Promise<string> =>
  withTimeout(
    requestToken(action),
    RECAPTCHA_TOKEN_TIMEOUT_MS,
    abandonPendingScript,
  );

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

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  onTimeout: () => void,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new Error("reCAPTCHA did not answer in time."));
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
