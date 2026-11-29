import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PublicationReview } from "../ui/publication-review";
import type { DraftComparison } from "@/lib/endatix-api/forms/types";
import { publicationRows } from "../publication-rows";
import { Comparison } from "../ui/publication-review";
import exportNames from "./fixtures/export-name-findings.json";
import type { FormCheckFinding } from "@/lib/endatix-api/forms/types";

it("renders pending checks, grouped findings and saved changes without native groupBy", () => {
  // Arrange
  const mapGroup = Object.getOwnPropertyDescriptor(Map, "groupBy");
  const objectGroup = Object.getOwnPropertyDescriptor(Object, "groupBy");
  Reflect.deleteProperty(Map, "groupBy");
  Reflect.deleteProperty(Object, "groupBy");
  try {
    // Act
    const pending = publicationRows({status:"pending", id:null, findings:[]});
    const rows = publicationRows({status:"checked", id:"12", findings:exportNames as FormCheckFinding[]});
    render(<Comparison diff={{publishedNumber:3, draftJson:'{"pages":[{"name":"__proto__"}]}',
      changes:[{kind:"added", path:"/pages/name:__proto__"}]}}/>);
    // Assert
    expect(pending.map(row => row.status)).toEqual(["Pending", "Pending", "Pending"]);
    expect(rows[0].groups[0].members.map(member => member.key)).toEqual(exportNames.map(finding => finding.key));
    expect(screen.getByRole("heading", {name:"__proto__"})).toBeTruthy();
  } finally {
    if (mapGroup) Object.defineProperty(Map, "groupBy", mapGroup);
    if (objectGroup) Object.defineProperty(Object, "groupBy", objectGroup);
  }
});

function review(diff: DraftComparison) {
  return render(<PublicationReview diff={diff} note="" onNote={vi.fn()}/>);
}

it("uses first-version copy only for an explicitly unpublished form", () => {
  // Arrange & Act
  const first = review({publishedNumber:null,changes:[]});
  // Assert
  expect(screen.getByRole("heading", {name:"First version"})).toBeTruthy();
  expect(screen.queryByText(/What changed since/)).toBeNull();
  first.unmount();
  // Act & Assert
  review({publishedNumber:4,changes:[]});
  expect(screen.queryByRole("heading", {name:"First version"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/What changed since v4/}));
  expect(screen.getByText("No changes since v4.")).toBeTruthy();
});
