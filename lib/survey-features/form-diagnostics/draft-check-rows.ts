import type { FormCheckFinding, FormCheckReport } from "@/lib/endatix-api/forms/draft-types";

/** The server's checks on the saved draft, as Diagnostics last read them. */
export type DraftChecksRead =
  | { status: "checking" }
  | { status: "unavailable" }
  | { status: "checked"; report: FormCheckReport };

type DraftCheckStatus = "OK" | "Needs review" | "Pending" | "Unavailable";
/** Label, detail, status: the shape of a row in "All checks and settings". */
export type DraftCheckRow = [string, string, DraftCheckStatus];

const EXPORT_NOT_CHECKED = "export/not-checked";
const OTHER = "Other publish checks";

// Draft-stage checks on the API, by code prefix. Export names run only when publishing.
const families: readonly [label: string, matches: (code: string) => boolean][] = [
  ["Question types", code => code.startsWith("element/")],
  ["Report column keys", code => code.startsWith("column/")],
  ["Reporting question limit", code => code.startsWith("reporting/")],
];

function familyOf(code: string): string {
  return families.find(([, matches]) => matches(code))?.[0] ?? OTHER;
}

function findingsRow(label: string, findings: readonly FormCheckFinding[]): DraftCheckRow {
  const [first] = findings;
  if (!first) return [label, "No issues", "OK"];
  const more = findings.length > 1 ? ` (+${findings.length - 1} more)` : "";
  const blocking = findings.some(f => f.blocking) ? " · Fix before publishing" : "";
  const review = findings.some(f => f.blocking || f.requiresAck || f.severity !== "info");
  return [label, `${first.message}${more}${blocking}`, review ? "Needs review" : "OK"];
}

/** Rows for "All checks and settings": every draft check, OK when it found nothing. */
export function draftCheckRows(read: DraftChecksRead): DraftCheckRow[] {
  if (read.status === "checking") return [["Publish checks", "Checking the saved draft…", "Pending"]];
  if (read.status === "unavailable") return [["Publish checks", "Could not complete check", "Unavailable"]];
  const findings = read.report.findings.filter(f => f.code !== EXPORT_NOT_CHECKED);
  const byFamily = (label: string) => findings.filter(f => familyOf(f.code) === label);
  const rows = families.map(([label]) => findingsRow(label, byFamily(label)));
  const exportNames = read.report.findings.some(f => f.code === EXPORT_NOT_CHECKED);
  rows.push(exportNames ? ["Export names", "Checked when you publish", "Pending"] : ["Export names", "No issues", "OK"]);
  const other = byFamily(OTHER);
  if (other.length > 0) rows.push(findingsRow(OTHER, other));
  return rows;
}
