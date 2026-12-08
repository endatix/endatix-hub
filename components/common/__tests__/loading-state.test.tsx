import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LoadingState } from "../loading-state";

describe("LoadingState", () => {
  it("announces the wait as a status with its label only", () => {
    // Arrange & Act
    render(
      <LoadingState label="Loading designer...">
        <button type="button">Cancel</button>
      </LoadingState>,
    );

    // Assert
    expect(screen.getByRole("status").textContent).toBe("Loading designer...");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("hides the spinning ring from screen readers", () => {
    // Arrange & Act
    const { container } = render(
      <LoadingState label="Loading conversation..." />,
    );

    // Assert
    const ring = container.querySelector(".animate-spin");
    expect(ring?.getAttribute("aria-hidden")).toBe("true");
  });
});
