import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarAccount } from "@/components/layout-ui/sidebar/sidebar-account";
import { SidebarProvider } from "@/components/ui/sidebar";

const { useSession } = vi.hoisted(() => ({ useSession: vi.fn() }));

vi.mock("next-auth/react", () => ({ useSession }));

vi.mock("@/components/layout-ui/sidebar/nav-user", () => ({
  default: ({ trigger }: { trigger: React.ReactNode }) => trigger,
}));

function renderAccount() {
  render(
    <SidebarProvider>
      <SidebarAccount />
    </SidebarProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
});

describe("SidebarAccount", () => {
  it("shows who is signed in", () => {
    useSession.mockReturnValue({
      data: { user: { name: "Ada", email: "ada@example.com" } },
    });

    renderAccount();

    expect(screen.getByText("ada@example.com")).toBeDefined();
    expect(screen.getByText("Signed in")).toBeDefined();
  });

  it("offers sign-in when there is no user", () => {
    useSession.mockReturnValue({ data: { user: null } });

    renderAccount();

    expect(screen.getByText("Sign in")).toBeDefined();
  });
});
