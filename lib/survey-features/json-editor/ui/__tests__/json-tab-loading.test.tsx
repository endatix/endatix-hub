import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { JsonTabLoading } from "../json-tab-loading";

describe("JsonTabLoading", () => {
  it("announces the wait as a status and cancels it", () => {
    const onCancel = vi.fn();
    render(<JsonTabLoading visible onCancel={onCancel} />);
    expect(screen.getByRole("status").textContent).toBe("Loading the JSON editor...");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("renders nothing when not waiting", () => {
    const { container } = render(<JsonTabLoading visible={false} onCancel={vi.fn()} />);
    expect(container.childElementCount).toBe(0);
  });
});
