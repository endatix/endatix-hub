import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
      says: ["Not published yet", "Publish and open it to accept submissions"],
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
    render(<FormSummaryCards form={{ ...FORM, ...form }} mayPublish />);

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
      render(
        <FormSummaryCards
          form={{ ...FORM, isPublic, isEnabled, publishedAt }}
          mayPublish
        />,
      );

      // Assert
      expect(screen.getByText(detail)).toBeDefined();
    },
  );
});

const LIVE = {
  ...FORM,
  publishedAt: "2026-12-20T10:00:00Z",
  publishedBy: "501",
  publishedByName: "Ana Petrova",
  activeNumber: 3,
  hasUnpublishedChanges: false,
  draftModifiedAt: null,
} as Form;

const renderCards = (form: Partial<Form>, mayPublish = true) =>
  render(
    <FormSummaryCards form={{ ...LIVE, ...form }} mayPublish={mayPublish} />,
  );

const card = (label: string) => {
  const found = screen.getByText(label).closest("a");
  if (!found) throw new Error(`No ${label} card`);
  return found;
};

describe("FormSummaryCards version", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-20T12:00:00Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    {
      name: "published by a member",
      form: {},
      says: "Published 2 hours ago by Ana Petrova",
    },
    {
      name: "published by someone who has left",
      form: { publishedByName: undefined },
      says: "Published 2 hours ago",
    },
    {
      name: "from before publishers were recorded",
      form: { publishedBy: null, publishedByName: undefined },
      says: "Live since Dec 20, 2026",
    },
  ])("says who and when for a form $name", ({ form, says }) => {
    // Arrange & Act
    renderCards(form);

    // Assert
    expect(card("Version").textContent).toContain("v3");
    expect(screen.getByText(says)).toBeDefined();
    expect(screen.queryByText("Unpublished changes")).toBeNull();
  });

  it("marks waiting edits and opens the designer", () => {
    // Arrange & Act
    renderCards({ hasUnpublishedChanges: true });

    // Assert
    const version = card("Version");
    expect(version.textContent).toContain("Unpublished changes");
    expect(version.textContent).toContain("Open designer");
    expect(version.getAttribute("href")).toBe("/forms/7/design");
  });

  it.each([
    [true, true, "Publish it to accept submissions"],
    [false, true, "Publish and open it to accept submissions"],
    [true, false, "Nobody can respond yet"],
    [false, false, "Nobody can respond yet"],
  ])(
    "of a never published form, on %s, for someone who may publish %s",
    (isEnabled, mayPublish, says) => {
      // Arrange & Act
      renderCards(
        {
          isEnabled,
          publishedAt: null,
          publishedBy: null,
          activeNumber: null,
          hasUnpublishedChanges: true,
        },
        mayPublish,
      );

      // Assert
      expect(card("Version").textContent).toContain("Not published yet");
      expect(card("Version").textContent).toContain(says);
      expect(card("Status").textContent).toContain(says);
      expect(screen.queryByText("Unpublished changes")).toBeNull();
    },
  );

  it("is left out for an API that does not send the draft date", () => {
    // Arrange & Act
    renderCards({ draftModifiedAt: undefined, hasUnpublishedChanges: true });

    // Assert
    expect(screen.queryByText("Version")).toBeNull();
  });

  it("counts saved edits as the last change", () => {
    // Arrange & Act
    renderCards({ draftModifiedAt: "2026-12-20T11:55:00Z" });

    // Assert
    expect(screen.getByText("5 minutes ago")).toBeDefined();
  });
});
