import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { JsonTabLoading } from "../json-tab-loading";

function CoveredCreator({ visible }: Readonly<{ visible: boolean }>) {
  return (
    <div>
      <JsonTabLoading visible={visible} onCancel={vi.fn()} />
      <button type="button">JSON Editor</button>
    </div>
  );
}

describe("JsonTabLoading", () => {
  it("announces the wait as a status and cancels it", () => {
    // Arrange
    const onCancel = vi.fn();
    render(<JsonTabLoading visible onCancel={onCancel} />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    // Assert
    expect(screen.getByRole("status").textContent).toBe(
      "Loading the JSON editor...",
    );
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("renders nothing when not waiting", () => {
    // Arrange, Act
    const { container } = render(
      <JsonTabLoading visible={false} onCancel={vi.fn()} />,
    );

    // Assert
    expect(container.childElementCount).toBe(0);
  });

  it("moves focus to Cancel and makes the covered Creator inert while waiting", () => {
    // Arrange
    const { rerender } = render(<CoveredCreator visible={false} />);
    const tab = screen.getByRole("button", { name: "JSON Editor" });
    tab.focus();

    // Act
    rerender(<CoveredCreator visible />);

    // Assert
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Cancel" }),
    );
    expect(tab.hasAttribute("inert")).toBe(true);
  });

  it("gives focus back and frees the Creator when the wait ends", () => {
    // Arrange
    const { rerender } = render(<CoveredCreator visible={false} />);
    const tab = screen.getByRole("button", { name: "JSON Editor" });
    tab.focus();
    rerender(<CoveredCreator visible />);

    // Act
    rerender(<CoveredCreator visible={false} />);

    // Assert
    expect(tab.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(tab);
  });
});
