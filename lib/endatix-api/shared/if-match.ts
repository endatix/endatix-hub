/** Request options that make a write conditional on the version the caller last read. */
export function ifMatch(version: string) {
  return { headers: { "If-Match": `"${version}"` } };
}
