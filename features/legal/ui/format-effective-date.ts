const effectiveDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

/** The same text on the server and in the browser, so it never mismatches on hydration. */
export function formatEffectiveDate(value: string) {
  return effectiveDate.format(new Date(value));
}
