import type { FormCheckFinding, FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
import type { CheckRow } from "./check-row";

/** The server's checks on the saved draft, as Diagnostics last read them. */
export type DraftChecksRead =
  | { status: "checking" }
  | { status: "unavailable"; message?: string }
  | { status: "checked"; report: FormCheckReport };


// The draft stage's note that export names are checked when publishing: not a row of its own.
const EXPORT_NOT_CHECKED = "export/not-checked";
const OTHER = "Other publish checks";

// Draft-stage checks on the API, by code prefix.
const families: readonly [label: string, prefixes: readonly string[]][] = [
  ["Survey structure", ["definition/"]],
  ["Question types", ["element/"]],
  ["Report column keys", ["column/", "panel/"]],
  ["Reporting limits", ["reporting/"]],
];

function familyOf(code: string): string {
  return families.find(([, prefixes]) => prefixes.some(prefix => code.startsWith(prefix)))?.[0] ?? OTHER;
}

const needsReview = (f: FormCheckFinding) => f.requiresAck || f.severity !== "info";

// The server refuses an unreadable survey before its other checks run: a block on survey-structure
// findings alone. Any other pass, warn or block ran them all; an outcome the Hub does not know claims nothing.
function checksRan({ outcome, findings }: FormCheckReport): boolean {
  if (outcome === "pass" || outcome === "warn") return true;
  if (outcome !== "block") return false;
  return !(findings.length > 0 && findings.every(f => f.code.startsWith("definition/")));
}

function findingsRow(label: string, findings: readonly FormCheckFinding[], ran: boolean): CheckRow {
  const [first] = findings;
  if (!first) return ran ? [label, "No issues", "OK"] : [label, "Not checked", "Unavailable"];
  const lead = findings.find(f => f.blocking) ?? findings.find(f => needsReview(f)) ?? first;
  const more = findings.length > 1 ? ` (+${findings.length - 1} more)` : "";
  const blocking = lead.blocking ? " · Fix before publishing" : "";
  const message = `${lead.message}${more}${blocking}`;
  if (lead.blocking || needsReview(lead)) return [label, message, "Needs review"];
  return [label, message, ran ? "OK" : "Unavailable"];
}

/** Rows for "All checks and settings": every draft check, OK when it ran and found nothing. */
export function draftCheckRows(read: DraftChecksRead): CheckRow[] {
  if (read.status === "checking") return [["Publish checks", "Checking the saved draft…", "Pending"]];
  if (read.status === "unavailable") return [["Publish checks", read.message ?? "Could not complete check", "Unavailable"]];
  const ran = checksRan(read.report);
  const findings = read.report.findings.filter(f => f.code !== EXPORT_NOT_CHECKED);
  const byFamily = (label: string) => findings.filter(f => familyOf(f.code) === label);
  const rows = families.map(([label]) => findingsRow(label, byFamily(label), ran));
  const other = byFamily(OTHER);
  if (other.length > 0) rows.push(findingsRow(OTHER, other, ran));
  return rows;
}
