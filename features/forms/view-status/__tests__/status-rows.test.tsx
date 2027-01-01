import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
} from "@/components/ui/dropdown-menu";
import { PhoneMenuItems } from "../status-rows";

vi.mock("@/lib/hosting", () => ({
  withBasePath: (path: string) => `/hub${path}`,
}));

describe("a phone's menu items", () => {
  it("send a link to the Hub under its base path", () => {
    // Arrange & Act
    render(
      <DropdownMenu open>
        <DropdownMenuContent>
          <PhoneMenuItems
            owner={{ formId: "42", scope: "scope" } as never}
            head={{ activeNumber: null } as never}
            draftLine={undefined}
            actions={[{ label: "Sign in", href: "/signin" }]}
            onCopyLink={() => {}}
            onSaveTheme={undefined}
          />
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    // Assert
    const signIn = screen.getByRole("menuitem", { name: "Sign in" });
    expect(signIn.getAttribute("href")).toBe("/hub/signin");
  });
});
