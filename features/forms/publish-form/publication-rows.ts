import type { CheckState } from "./check-run";
import { groupFindings, type FindingGroup } from "./finding-groups";
import { exportFindingStatus } from "./status-observation";
import { groupBy } from "./group-by";

const descriptions = {
  "Export names":"Export column names for CSV, JSON and Excel",
  "Unknown references":"Expressions that name a question or variable",
  "Compile limit":"Reporting question and column limits",
  "Other publish checks":"Additional findings from the server",
};
const titles = ["Export names", "Unknown references", "Compile limit"] as const;
const outstanding = { pending:"Pending", checking:"Checking…", failed:"Could not complete check" } as const;

function checkTitle(code: string) {
  if (code.startsWith("export/")) return titles[0];
  if (code === "reference/unknown") return titles[1];
  if (code === "reporting/compile-limit") return titles[2];
  return "Other publish checks";
}

export function exportCheckStatus(check: CheckState) {
  return check.status === "checked" ? exportFindingStatus(check.findings) : outstanding[check.status];
}

function rowStatus(label: string, check: CheckState, groups: FindingGroup[]) {
  if (label === titles[0]) return exportCheckStatus(check);
  if (check.status !== "checked") return outstanding[check.status];
  return groups.some(group => group.blocking || group.keys.length) ? "Needs review" : "Checked";
}

export function publicationRows(check: CheckState) {
  const groups = groupFindings(check.findings);
  const byTitle = groupBy(groups, group => checkTitle(group.members[0].code));
  const labels = [...new Set([...titles, ...byTitle.keys()])];
  return labels.map(label => {
    const members = byTitle.get(label) ?? [];
    return {label, detail:descriptions[label], groups:members, blocking:members.some(group => group.blocking), status:rowStatus(label, check, members)};
  });
}
