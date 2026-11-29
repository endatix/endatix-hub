import { expect, it } from "vitest";
import type { FormCheckFinding } from "@/lib/endatix-api/forms/types";
import { groupFindings, reviewedGroup } from "../finding-groups";
import { publicationRows } from "../publication-rows";

const warning = (format: string): FormCheckFinding => ({
  key: `export/${format}`, code: "export/name-collision", severity: "warning", blocking: false,
  requiresAck: true, origin: "server", path: {element:"Id"}, message: `Rename the column for ${format}.`,
  group: {key:"question:Id", title:"Question ‘Id’ clashes with the submission Id column", affects:[format]},
});

it("keeps grouped export warnings and a blocking reference on their own check rows", () => {
  const reference = {...warning("ref"), group:null, code:"reference/unknown", blocking:true, requiresAck:false};
  const rows = publicationRows({status:"checked", id:null, findings:[warning("CSV"), warning("Excel"), reference]});
  expect(rows.map(row => [row.label, row.status, row.blocking])).toEqual([
    ["Export names", "Needs review", false], ["Unknown references", "Needs review", true],
    ["Compile limit", "Checked", false],
  ]);
  expect(rows[0].groups.map(group => group.affects)).toEqual([["CSV","Excel"]]);
});

it("reviews only the current individual members of a server group", () => {
  const [first] = groupFindings([warning("CSV"), warning("Excel")]);
  const receipt = reviewedGroup([],first,true);
  expect(first.affects).toEqual(["CSV","Excel"]);
  expect(receipt).toEqual(["export/CSV","export/Excel"]);
  const [expanded] = groupFindings([warning("CSV"),warning("Excel"),warning("JSON")]);
  expect(expanded.keys.every(key => receipt.includes(key))).toBe(false);
  expect(reviewedGroup(receipt, expanded, false)).toEqual([]);
});
