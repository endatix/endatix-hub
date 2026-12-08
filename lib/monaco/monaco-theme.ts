export const MONACO_THEME = {
  light: "endatix-light",
  dark: "endatix-dark",
} as const;

/** Every editor on a page shares one Monaco theme, so it follows the Hub theme alone. */
export function monacoThemeName(palette: string | undefined) {
  return palette === "dark" ? MONACO_THEME.dark : MONACO_THEME.light;
}
