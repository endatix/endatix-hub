import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChangeList } from "../change-list";

describe("ChangeList", () => {
  it("shows a row's old and new text without a React key warning", () => {
    // Arrange
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const rows = [
      {
        key: "changed:city",
        kind: "changed" as const,
        subject: "City",
        before: "Town",
        after: "City",
      },
    ];

    // Act
    render(<ChangeList pages={[{ key: "page1", title: "Page 1", rows }]} />);

    // Assert
    expect(screen.getByText("Town")).toBeDefined();
    expect(consoleError).not.toHaveBeenCalled();
  });
});
