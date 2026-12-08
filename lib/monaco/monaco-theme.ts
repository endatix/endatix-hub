import type * as MonacoApi from "monaco-editor/editor";

/** Monaco, once loaded: Survey Creator reads it from `window.monaco`. */
export type MonacoWindow = Window & { monaco?: typeof MonacoApi };

export const MONACO_THEME = {
  light: "endatix-light",
  dark: "endatix-dark",
} as const;

/** Every editor on a page shares one Monaco theme, so it follows the Hub theme alone. */
export function monacoThemeName(palette: string | undefined) {
  return palette === "dark" ? MONACO_THEME.dark : MONACO_THEME.light;
}

/**
 * Sets the page's Monaco theme when Monaco has loaded, else does nothing. It imports nothing
 * from Monaco, so code on any route can call it without making Monaco reachable from there.
 */
export function applyMonacoTheme(palette: string | undefined) {
  (window as MonacoWindow).monaco?.editor.setTheme(monacoThemeName(palette));
}
