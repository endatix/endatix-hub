import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Form } from "@/types";
import { FormSummaryCards } from "../form-summary-cards";

const FORM = {
  id: "7",
  name: "Survey",
  isEnabled: true,
  isPublic: true,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  modifiedAt: new Date("2026-12-02T10:00:00Z"),
} as unknown as Form;

describe("FormSummaryCards status", () => {
  it.each([
    {
      name: "published",
      form: { publishedAt: "2026-12-20T10:00:00Z" },
      says: ["Enabled", "Accepting submissions"],
      opens: "/forms/7/settings",
    },
    {
      name: "from an API that does not send the date",
      form: {},
      says: ["Enabled", "Accepting submissions"],
      opens: "/forms/7/settings",
    },
    {
      name: "not published yet",
      form: { publishedAt: null },
      says: ["Not published yet", "Publish it to accept submissions"],
      opens: "/forms/7/design",
    },
    {
      name: "off and not published yet",
      form: { publishedAt: null, isEnabled: false },
      says: ["Disabled", "Not accepting submissions"],
      opens: "/forms/7/settings",
    },
  ])("of a form that is $name", ({ form, says, opens }) => {
    // Arrange & Act
    render(<FormSummaryCards form={{ ...FORM, ...form }} />);

    // Assert
    const [label, detail] = says;
    expect(screen.getByText(label)).toBeDefined();
    expect(screen.getByText(detail).closest("a")?.getAttribute("href")).toBe(
      opens,
    );
  });
});

describe("FormSummaryCards visibility", () => {
  it.each([
    [true, "2026-12-20T10:00:00Z", "Anyone with the link can respond"],
    [true, null, "Anyone with the link, once published"],
    [false, "2026-12-20T10:00:00Z", "Only respondents you give access"],
    [false, null, "Only respondents you give access, once published"],
  ])(
    "of a form with isPublic %s, published at %s, reads %s",
    (isPublic, publishedAt, detail) => {
      // Arrange & Act
      render(<FormSummaryCards form={{ ...FORM, isPublic, publishedAt }} />);

      // Assert
      expect(screen.getByText(detail)).toBeDefined();
    },
  );
});
