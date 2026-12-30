import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import { Result } from "@/lib/result";
import { PlatformSupportLine } from "../ui/platform-support-line";

vi.mock("@/components/ui/toast", () => ({ toast: { error: vi.fn() } }));

describe("PlatformSupportLine", () => {
  it("names the customer, opens their forms and cannot be closed", () => {
    // Act
    render(<PlatformSupportLine tenantName="Acme" exitAction={vi.fn()} />);

    // Assert
    expect(screen.getByText("Support session open: Acme")).toBeDefined();
    expect(
      screen.getByRole("link", { name: "Open" }).getAttribute("href"),
    ).toBe("/forms");
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("ends the session and reports a failure", async () => {
    // Arrange
    const exitAction = vi.fn().mockResolvedValue(Result.error("No luck"));
    render(<PlatformSupportLine exitAction={exitAction} />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "End" }));

    // Assert
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No luck"));
  });
});
