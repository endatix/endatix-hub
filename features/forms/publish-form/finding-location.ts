import type { PublicationFinding } from "@/lib/endatix-api/forms/publication-types";

/** The last part of a survey address: `/pages/name:page1` gives `page1`, `/pages/index:0` gives `1`. */
function nameOf(address: string) {
  const last = address.slice(address.lastIndexOf("/") + 1);
  if (last.startsWith("index:"))
    return String(Number(last.slice("index:".length)) + 1);
  return last
    .replace(/^name:/, "")
    .replaceAll("~1", "/")
    .replaceAll("~0", "~");
}

/** The question or page a finding is about, as the author knows it. */
export function findingLocation({
  element,
  page,
}: PublicationFinding["path"]): string | undefined {
  if (element) return `Question ${nameOf(element)}`;
  return page ? `Page ${nameOf(page)}` : undefined;
}
