import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Form } from "@/types";
import { FormSummaryCards } from "../form-summary-cards";

const form: Form = {
  id: "9223372036854775806",
  name: "Expense intake",
  isEnabled: true,
  isPublic: true,
  folderId: null,
  createdAt: new Date("2026-11-27"),
  activeNumber: 2,
  publishedBy: "9223372036854775805",
  publishedAt: "2026-11-28T09:48:00Z",
  hasUnpublishedChanges: true,
};

describe("Overview Version card", () => {
  it("shows the published version, exact publisher and net change count", async () => {
    // Arrange & Act
    await act(async () => { render(
      <FormSummaryCards
        form={form}
        version={{ canEdit: true, comparison: Promise.resolve(3) }}
      />,
    ); });

    // Assert
    expect(screen.getByText("Live · v2")).toBeTruthy();
    expect(screen.getByText(/by user 9223372036854775805/)).toBeTruthy();
    expect(screen.getByText(/Published Nov 28/)).toBeTruthy();
    expect(await screen.findByText("3 unpublished changes")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Open designer" }).getAttribute("href"),
    ).toBe("/forms/9223372036854775806/design");
  });

  it("removes the footer when the comparison sees a newly clean draft", async () => {
    // Arrange & Act
    await act(async () => {
      render(<FormSummaryCards form={form} version={{canEdit: true, comparison: Promise.resolve(0)}} />);
    });

    // Assert
    expect(screen.getByText("Live · v2")).toBeTruthy();
    expect(screen.queryByRole("link", {name: "Open designer"})).toBeNull();
    expect(screen.queryByText(/unpublished change/i)).toBeNull();
  });

  it.each([
    [null, "Not published yet"],
    [undefined, "Version unavailable"],
  ] as const)(
    "distinguishes first publication from a missing wire field (%s)",
    (activeNumber, label) => {
      // Arrange & Act
      render(
        <FormSummaryCards
          form={{ ...form, activeNumber, publishedBy: null, publishedAt: null }}
          version={{ canEdit: false }}
        />,
      );

      // Assert
      expect(screen.getByText(label)).toBeTruthy();
      expect(screen.getByText("Unpublished changes")).toBeTruthy();
      expect(screen.queryByRole("link", { name: "Open designer" })).toBeNull();
    },
  );

  it("omits the footer after publishing, even when attribution is unavailable", () => {
    // Arrange & Act
    render(
      <FormSummaryCards
        form={{
          ...form,
          publishedBy: null,
          publishedAt: null,
          hasUnpublishedChanges: false,
        }}
        version={{ canEdit: true }}
      />,
    );

    // Assert
    expect(screen.getByText("Publication details unavailable")).toBeTruthy();
    expect(screen.queryByText(/unpublished changes/i)).toBeNull();
    expect(screen.queryByRole("link", { name: "Open designer" })).toBeNull();
  });

  it("keeps the shared preview and legacy summary free of publication details", () => {
    // Arrange & Act
    render(<FormSummaryCards form={form} />);

    // Assert
    expect(screen.queryByText("Version")).toBeNull();
    expect(screen.getByText("Last changed")).toBeTruthy();
  });
});
