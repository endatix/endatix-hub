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
  const report: FormCheckReport = {
    draftVersion: "3",
    contentHash: "a".repeat(64),
    outcome: "pass",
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

  it("lists every draft check as OK on a clean draft and leaves export names to publishing", () => {
    const rows = draftCheckRows(checked(exportNotChecked));

    expect(rows).toEqual([
      ["Question types", "No issues", "OK"],
      ["Report column keys", "No issues", "OK"],
      ["Reporting question limit", "No issues", "OK"],
      ["Export names", "Checked when you publish", "Pending"],
    ]);
  });

  it("marks the reporting question limit for review with the server's message", () => {
    const limit = finding("reporting/compile-limit", {
      message: "The form produces 1,200 report columns; the limit is 1,000.",
    });

    const rows = draftCheckRows(checked(limit, exportNotChecked));

    expect(row(rows, "Reporting question limit")).toEqual([
      "Reporting question limit",
      "The form produces 1,200 report columns; the limit is 1,000.",
      "Needs review",
    ]);
  });

  it("says a blocking finding must be fixed and counts the rest of its family", () => {
    const duplicates = [
      finding("column/duplicate-key", { key: "a", severity: "error", blocking: true, message: "Key 'a' repeats." }),
      finding("column/check-incomplete", { severity: "error", blocking: true, message: "Not all keys checked." }),
    ];

    const rows = draftCheckRows(checked(...duplicates));

    expect(row(rows, "Report column keys")).toEqual([
      "Report column keys",
      "Key 'a' repeats. (+1 more) · Fix before publishing",
      "Needs review",
    ]);
  });

  it("keeps a finding whose check has no row of its own", () => {
    const shape = finding("survey/unreadable", { severity: "error", blocking: true, message: "The survey cannot be read." });

    const rows = draftCheckRows(checked(shape));

    expect(row(rows, "Other publish checks")).toEqual([
      "Other publish checks",
      "The survey cannot be read. · Fix before publishing",
      "Needs review",
    ]);
  });

  it("shows an information finding without asking for review", () => {
    const note = finding("element/unknown-type", { severity: "info", requiresAck: false, message: "A note." });

    expect(row(draftCheckRows(checked(note)), "Question types")).toEqual(["Question types", "A note.", "OK"]);
  });
});
