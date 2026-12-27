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
      says: ["Open", "Accepting submissions"],
      opens: "/forms/7/settings",
    },
    {
      name: "from an API that does not send the date",
      form: {},
      says: ["Open", "Accepting submissions"],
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
      says: [
        "Not published yet",
        "Publish it, then open it to accept submissions",
      ],
      opens: "/forms/7/design",
    },
    {
      name: "closed",
      form: { publishedAt: "2026-12-20T10:00:00Z", isEnabled: false },
      says: ["Closed", "Not accepting submissions"],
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
    [true, true, "2026-12-20T10:00:00Z", "Anyone with the link can respond"],
    [true, true, null, "Anyone with the link, once published"],
    [true, false, "2026-12-20T10:00:00Z", "Anyone with the link, once open"],
    [false, true, "2026-12-20T10:00:00Z", "Only respondents you give access"],
    [false, true, null, "Only respondents you give access, once published"],
    [
      false,
      false,
      "2026-12-20T10:00:00Z",
      "Only respondents you give access, once open",
    ],
  ])(
    "of a form with isPublic %s, isEnabled %s, published at %s, reads %s",
    (isPublic, isEnabled, publishedAt, detail) => {
      // Arrange & Act
      render(<FormSummaryCards form={{ ...FORM, isPublic, isEnabled, publishedAt }} />);

      // Assert
      expect(screen.getByText(detail)).toBeDefined();
    },
  );
});
