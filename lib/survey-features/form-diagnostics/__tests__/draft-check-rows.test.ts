import { describe, expect, it } from "vitest";
import type { FormCheckFinding, FormCheckReport } from "@/lib/endatix-api/forms/draft-types";
import { draftCheckRows } from "../draft-check-rows";

function finding(code: string, overrides: Partial<FormCheckFinding> = {}): FormCheckFinding {
  return {
    key: `${code}:`,
    code,
    severity: "warning",
    blocking: false,
    requiresAck: true,
    message: `${code} message`,
    path: {},
    origin: "server",
    ...overrides,
  };
}

const exportNotChecked = finding("export/not-checked", {
  severity: "info",
  requiresAck: false,
  message: "Export names have not been checked.",
});

function checked(...findings: FormCheckFinding[]) {
  const outcome = findings.some(f => f.blocking) ? "block" : findings.some(f => f.requiresAck) ? "warn" : "pass";
  const report: FormCheckReport = {
    draftVersion: "3",
    contentHash: "a".repeat(64),
    outcome,
    findings,
  };
  return { status: "checked", report } as const;
}

function row(rows: ReturnType<typeof draftCheckRows>, label: string) {
  return rows.find(([name]) => name === label);
}

describe("draftCheckRows", () => {
  it("shows one pending row while the saved draft is checked", () => {
    expect(draftCheckRows({ status: "checking" })).toEqual([
      ["Publish checks", "Checking the saved draft…", "Pending"],
    ]);
  });

  it("shows one unavailable row when the check could not run", () => {
    expect(draftCheckRows({ status: "unavailable" })).toEqual([
      ["Publish checks", "Could not complete check", "Unavailable"],
    ]);
  });

  it("lists every draft check as OK on a clean draft", () => {
    const rows = draftCheckRows(checked(exportNotChecked));

    expect(rows).toEqual([
      ["Survey structure", "No issues", "OK"],
      ["Question types", "No issues", "OK"],
      ["Report column keys", "No issues", "OK"],
      ["Reporting limits", "No issues", "OK"],
    ]);
  });

  it("lists every draft check as OK on a clean report with no findings at all", () => {
    expect(draftCheckRows(checked())).toEqual([
      ["Survey structure", "No issues", "OK"],
      ["Question types", "No issues", "OK"],
      ["Report column keys", "No issues", "OK"],
      ["Reporting limits", "No issues", "OK"],
    ]);
  });

  it("leads a row with its blocking finding, whatever order the server sent", () => {
    const findings = [
      finding("panel/note", { severity: "info", requiresAck: false, message: "A note." }),
      finding("column/duplicate-key", { severity: "error", blocking: true, message: "Key 'a' repeats." }),
    ];

    expect(row(draftCheckRows(checked(...findings)), "Report column keys")).toEqual([
      "Report column keys",
      "Key 'a' repeats. (+1 more) · Fix before publishing",
      "Needs review",
    ]);
  });

  it("leads with a finding that needs review over an information one", () => {
    const findings = [
      finding("element/a", { severity: "info", requiresAck: false, message: "A note." }),
      finding("element/b", { message: "Unknown element type 'x'." }),
    ];

    expect(row(draftCheckRows(checked(...findings)), "Question types")?.[1]).toBe("Unknown element type 'x'. (+1 more)");
  });

  it("marks the other checks as not run when the server refused an unreadable survey", () => {
    const unreadable = finding("definition/invalid-shape", { severity: "error", blocking: true, message: "The survey cannot be read." });

    const rows = draftCheckRows(checked(unreadable));

    expect(rows).toEqual([
      ["Survey structure", "The survey cannot be read. · Fix before publishing", "Needs review"],
      ["Question types", "Not checked", "Unavailable"],
      ["Report column keys", "Not checked", "Unavailable"],
      ["Reporting limits", "Not checked", "Unavailable"],
    ]);
  });

  it("does not claim a check ran when the report's outcome is unknown", () => {
    const { report } = checked(exportNotChecked);

    const rows = draftCheckRows({ status: "checked", report: { ...report, outcome: "inconclusive" } });

    expect(rows).toEqual([
      ["Survey structure", "Not checked", "Unavailable"],
      ["Question types", "Not checked", "Unavailable"],
      ["Report column keys", "Not checked", "Unavailable"],
      ["Reporting limits", "Not checked", "Unavailable"],
    ]);
  });

  it("still shows the findings of a report whose outcome is unknown", () => {
    const { report } = checked(finding("element/unknown-type", { message: "Unknown element type 'x'." }));

    const rows = draftCheckRows({ status: "checked", report: { ...report, outcome: "inconclusive" } });

    expect(rows).toEqual([
      ["Survey structure", "Not checked", "Unavailable"],
      ["Question types", "Unknown element type 'x'.", "Needs review"],
      ["Report column keys", "Not checked", "Unavailable"],
      ["Reporting limits", "Not checked", "Unavailable"],
    ]);
  });

  it("keeps an information finding but not its OK when the report's outcome is unknown", () => {
    const { report } = checked(finding("element/unknown-type", { severity: "info", requiresAck: false, message: "A note." }));

    const rows = draftCheckRows({ status: "checked", report: { ...report, outcome: "inconclusive" } });

    expect(row(rows, "Question types")).toEqual(["Question types", "A note.", "Unavailable"]);
  });

  it("marks the reporting limits for review with the server's message", () => {
    const limit = finding("reporting/compile-limit", { message: "Reporting will not compile this form." });

    const rows = draftCheckRows(checked(limit, exportNotChecked));

    expect(row(rows, "Reporting limits")).toEqual([
      "Reporting limits",
      "Reporting will not compile this form.",
      "Needs review",
    ]);
  });

  it("says a blocking finding must be fixed and counts the rest of its family", () => {
    const duplicates = [
      finding("column/duplicate-key", { key: "a", severity: "error", blocking: true, message: "Key 'a' repeats." }),
      finding("panel/duplicate-value-name", { severity: "error", blocking: true, message: "Two panels share a name." }),
    ];

    const rows = draftCheckRows(checked(...duplicates, exportNotChecked));

    expect(row(rows, "Report column keys")).toEqual([
      "Report column keys",
      "Key 'a' repeats. (+1 more) · Fix before publishing",
      "Needs review",
    ]);
  });

  it("keeps a finding whose check has no row of its own", () => {
    const later = finding("theme/missing", { message: "The theme is missing." });

    const rows = draftCheckRows(checked(later, exportNotChecked));

    expect(row(rows, "Other publish checks")).toEqual(["Other publish checks", "The theme is missing.", "Needs review"]);
  });

  it("shows an information finding without asking for review", () => {
    const note = finding("element/unknown-type", { severity: "info", requiresAck: false, message: "A note." });

    expect(row(draftCheckRows(checked(note, exportNotChecked)), "Question types")).toEqual(["Question types", "A note.", "OK"]);
  });
});
