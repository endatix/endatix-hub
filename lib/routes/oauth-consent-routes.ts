/** Also detect an encoded sign-in return path or a nested referrer before telemetry export. */
export function containsOAuthConsentRoute(value: unknown) {
  if (typeof value !== "string") return false;
  const decoded = value.replace(/%(?:25)*([\da-f]{2})/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return /\/(?:oauth\/(?:consent|interactions|resume|device\/inspect)|device)(?:[/?#&\s"']|$)/i.test(decoded);
}
