import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
} from "@/components/ui/dropdown-menu";
import { MenuAction } from "../designer-save-status";

describe("a phone's menu action", () => {
  it("opens a link in a new tab", () => {
    // Arrange & Act
    render(
      <DropdownMenu open>
        <DropdownMenuContent>
          <MenuAction label="Sign in" href="/signin" />
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    // Assert
    const signIn = screen.getByRole("menuitem", { name: "Sign in" });
    expect(signIn.getAttribute("href")).toBe("/signin");
    expect(signIn.getAttribute("target")).toBe("_blank");
  });
});
