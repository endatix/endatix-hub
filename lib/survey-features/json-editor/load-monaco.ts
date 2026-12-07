"use client";

import type * as MonacoApi from "monaco-editor/editor";

export type Monaco = typeof MonacoApi;

type MonacoWindow = Window & { monaco?: Monaco };

export const MONACO_THEME = {
  light: "endatix-light",
  dark: "endatix-dark",
} as const;

let loading: Promise<Monaco> | null = null;

async function importMonaco(): Promise<Monaco> {
  const { monaco } = await import("./monaco-setup");
  (window as MonacoWindow).monaco = monaco;
  return monaco;
}

/**
 * Loads Monaco once, from the Hub's own chunks, and sets `window.monaco`,
 * which Survey Creator reads when it builds the JSON Editor tab. A failed
 * load is not cached, so the next call tries again.
 */
export function loadMonaco(): Promise<Monaco> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Monaco is client-only"));
  }
  loading ??= importMonaco().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Monaco when it has loaded, else undefined. Never starts a load. */
export function loadedMonaco(): Monaco | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as MonacoWindow).monaco;
}

/** Starts loading Monaco now, e.g. when the author points at a form they may open in the Designer. */
export function preloadMonaco(): void {
  if (typeof window === "undefined" || loadedMonaco()) return;
  loadMonaco().catch(() => undefined);
}

/** Starts loading Monaco when the browser is idle, so a JSON editor opens without a wait. */
export function warmMonaco(): () => void {
  if (typeof window === "undefined" || loadedMonaco()) return () => {};
  if ("requestIdleCallback" in window) {
    const handle = window.requestIdleCallback(preloadMonaco, { timeout: 5000 });
    return () => window.cancelIdleCallback(handle);
  }
  const handle = globalThis.setTimeout(preloadMonaco, 1);
  return () => globalThis.clearTimeout(handle);
}

/** Every editor on a page shares one Monaco theme, so it follows the Hub theme alone. */
export function monacoThemeName(palette: string | undefined) {
  return palette === "dark" ? MONACO_THEME.dark : MONACO_THEME.light;
}

export function applyMonacoTheme(palette: string | undefined) {
  loadedMonaco()?.editor.setTheme(monacoThemeName(palette));
}
