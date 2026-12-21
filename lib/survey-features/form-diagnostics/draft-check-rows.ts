import type { FormCheckFinding, FormCheckReport } from "@/lib/endatix-api/forms/draft-types";

/** The server's checks on the saved draft, as Diagnostics last read them. */
export type DraftChecksRead =
  | { status: "checking" }
  | { status: "unavailable"; message?: string }
  | { status: "checked"; report: FormCheckReport };

type DraftCheckStatus = "OK" | "Needs review" | "Pending" | "Unavailable";
/** Label, detail, status: the shape of a row in "All checks and settings". */
export type DraftCheckRow = [string, string, DraftCheckStatus];

// The draft stage adds this marker once its checks ran; export names are checked when publishing.
const CHECKS_RAN = "export/not-checked";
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

function findingsRow(label: string, findings: readonly FormCheckFinding[], ran: boolean): DraftCheckRow {
  const [first] = findings;
  if (!first) return ran ? [label, "No issues", "OK"] : [label, "Not checked", "Unavailable"];
  const more = findings.length > 1 ? ` (+${findings.length - 1} more)` : "";
  const blocking = findings.some(f => f.blocking) ? " · Fix before publishing" : "";
  const review = findings.some(f => f.blocking || f.requiresAck || f.severity !== "info");
  return [label, `${first.message}${more}${blocking}`, review ? "Needs review" : "OK"];
}

/** Rows for "All checks and settings": every draft check, OK when it ran and found nothing. */
export function draftCheckRows(read: DraftChecksRead): DraftCheckRow[] {
  if (read.status === "checking") return [["Publish checks", "Checking the saved draft…", "Pending"]];
  if (read.status === "unavailable") return [["Publish checks", read.message ?? "Could not complete check", "Unavailable"]];
  // An unreadable survey is refused before any check runs: its other rows are not OK.
  const ran = read.report.findings.some(f => f.code === CHECKS_RAN);
  const findings = read.report.findings.filter(f => f.code !== CHECKS_RAN);
  const byFamily = (label: string) => findings.filter(f => familyOf(f.code) === label);
  const rows = families.map(([label]) => findingsRow(label, byFamily(label), ran));
  const other = byFamily(OTHER);
  if (other.length > 0) rows.push(findingsRow(OTHER, other, ran));
  return rows;
}
