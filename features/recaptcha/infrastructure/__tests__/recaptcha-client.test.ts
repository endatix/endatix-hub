// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getReCaptchaToken,
  RECAPTCHA_TOKEN_TIMEOUT_MS,
} from "../recaptcha-client";

vi.mock("../../recaptcha-config", () => ({
  recaptchaConfig: {
    SITE_KEY: "site-key",
    JS_URL: "https://recaptcha.test/api.js",
  },
}));

function stubGrecaptcha(
  execute: () => Promise<string>,
  ready: (callback: () => void) => void = (callback) => callback(),
) {
  vi.stubGlobal("grecaptcha", { ready, execute });
}

function injectedScript(): HTMLScriptElement | null {
  return document.head.querySelector(
    'script[src="https://recaptcha.test/api.js"]',
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  injectedScript()?.remove();
});

describe("getReCaptchaToken", () => {
  it("resolves with the token reCAPTCHA returns", async () => {
    stubGrecaptcha(() => Promise.resolve("token-123"));

    await expect(getReCaptchaToken("submit_form")).resolves.toBe("token-123");
  });

  it("rejects when reCAPTCHA fails instead of hanging", async () => {
    stubGrecaptcha(() => Promise.reject(new Error("reCAPTCHA unavailable")));

    await expect(getReCaptchaToken("submit_form")).rejects.toThrow(
      "reCAPTCHA unavailable",
    );
  });

  it("rejects when execute throws, as it does for a key the script did not load", async () => {
    stubGrecaptcha(
      () => {
        throw new Error("Invalid site key or not loaded in api.js");
      },
      (callback) => setTimeout(callback, 0),
    );

    await expect(getReCaptchaToken("submit_form")).rejects.toThrow(
      "Invalid site key or not loaded in api.js",
    );
  });

  it("rejects after the timeout when reCAPTCHA never becomes ready", async () => {
    vi.useFakeTimers();
    stubGrecaptcha(
      () => Promise.resolve("never-issued"),
      () => {},
    );

    const token = getReCaptchaToken("submit_form");
    const settled = expect(token).rejects.toThrow(/did not answer/);
    await vi.advanceTimersByTimeAsync(RECAPTCHA_TOKEN_TIMEOUT_MS);

    await settled;
  });

  it("rejects when the reCAPTCHA script fails to load", async () => {
    vi.stubGlobal("grecaptcha", undefined);

    const token = getReCaptchaToken("submit_form");
    injectedScript()?.dispatchEvent(new Event("error"));

    await expect(token).rejects.toThrow(/failed to load/);
    expect(injectedScript()).toBeNull();
  });

  it("adds one script tag for a retry while the first load is still pending", async () => {
    vi.stubGlobal("grecaptcha", undefined);

    const first = getReCaptchaToken("submit_form");
    const retry = getReCaptchaToken("submit_form");

    expect(
      document.head.querySelectorAll(
        'script[src="https://recaptcha.test/api.js"]',
      ),
    ).toHaveLength(1);
    injectedScript()?.dispatchEvent(new Event("error"));
    await expect(first).rejects.toThrow(/failed to load/);
    await expect(retry).rejects.toThrow(/failed to load/);
  });
});
