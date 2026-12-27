import type { PublicationFinding } from "@/lib/endatix-api/forms/publication-types";

/** Findings with one cause: the same check says the same thing, in one place or many. */
export type FindingGroup = {
  id: string;
  message: string;
  isBlocking: boolean;
  findings: PublicationFinding[];
};

export function groupFindings(findings: PublicationFinding[]): FindingGroup[] {
  const groups = new Map<string, FindingGroup>();
  for (const finding of findings) {
    const { code, message, blocking: isBlocking } = finding;
    const id = JSON.stringify([code, message, isBlocking]);
    const group = groups.get(id) ?? { id, message, isBlocking, findings: [] };
    group.findings.push(finding);
    groups.set(id, group);
  }
  return [...groups.values()];
}
