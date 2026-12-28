import { render, screen } from "@testing-library/react";
import { LockKeyhole } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { RespondentScreen } from "../respondent-screen";

const SCREEN = {
  action: "Sign in",
  heading: "Sign in again to continue",
  icon: LockKeyhole,
  message: ["Your last changes on this page were not saved."],
  onSeen: vi.fn(),
  tone: "neutral" as const,
};

describe("RespondentScreen", () => {
  it.each([
    { isEmbed: true, target: "_top" },
    { isEmbed: false, target: null },
  ])(
    "opens a link in the whole window: embed $isEmbed",
    ({ isEmbed, target }) => {
      // Act
      render(<RespondentScreen {...SCREEN} href="/signin" isEmbed={isEmbed} />);

      // Assert
      const link = screen.getByRole("link", { name: "Sign in" });
      expect(link.getAttribute("href")).toBe("/signin");
      expect(link.getAttribute("target")).toBe(target);
      expect(screen.queryByRole("button")).toBeNull();
    },
  );

  it("offers a button for an action on this page", () => {
    // Arrange
    const onAction = vi.fn();
    render(
      <RespondentScreen {...SCREEN} isEmbed={false} onAction={onAction} />,
    );

    // Act
    screen.getByRole("button", { name: "Sign in" }).click();

    // Assert
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });
});
