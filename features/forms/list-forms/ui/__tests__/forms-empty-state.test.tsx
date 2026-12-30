import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FormsEmptyState } from "../forms-empty-state";

vi.mock("@/features/forms/starter-templates/ui/first-form-screen", () => ({
  FirstFormScreen: ({ organizationName }: { organizationName?: string }) => (
    <div>Starters for {organizationName}</div>
  ),
}));

describe("FormsEmptyState", () => {
  it("shows the starters for a first form", () => {
    // Act
    render(
      <FormsEmptyState
        kind="first-form"
        canCreateForms
        organizationName="Acme"
      />,
    );

    // Assert
    expect(screen.getByText("Starters for Acme")).toBeTruthy();
  });

  it.each([
    ["all", "No forms yet"],
    ["unassigned", "No unassigned forms yet"],
  ] as const)(
    "offers a create button in the %s view only to someone who can use it",
    (kind, title) => {
      // Arrange
      const view = render(<FormsEmptyState kind={kind} canCreateForms />);
      expect(screen.getByText(title)).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Create a Form" }),
      ).toBeTruthy();

      // Act
      view.rerender(<FormsEmptyState kind={kind} canCreateForms={false} />);

      // Assert
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.queryByText(/create (a|your)/i)).toBeNull();
    },
  );
});
