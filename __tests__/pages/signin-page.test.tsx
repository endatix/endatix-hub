import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SignInPage from "@/app/(auth)/signin/page";
import { auth } from "@/auth";

vi.mock("@/auth", () => ({ auth: vi.fn(), authPresentation: [] }));
vi.mock("@/lib/branding/server", () => ({
  getBrand: vi.fn(),
  brandAuthors: vi.fn(),
}));
vi.mock("@/features/auth/use-cases/signin/ui/signin-form", () => ({
  default: () => null,
}));

const open = async (returnUrl?: string) =>
  render(await SignInPage({ searchParams: Promise.resolve({ returnUrl }) }));

describe("the sign-in page for somebody who is signed in", () => {
  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue({ user: { name: "Bo" } } as never);
  });

  it("leads back to the page they came from, and to the sign-out for another account", async () => {
    // Arrange & Act
    await open("/share/42?src=partner");

    // Assert
    const back = screen.getByRole("link", { name: "Continue" });
    expect(back.getAttribute("href")).toBe("/share/42?src=partner");
    expect(screen.getByRole("link", { name: "sign out" })).toBeTruthy();
    expect(screen.queryByText("Go to Forms")).toBeNull();
  });

  it("leads to the forms when they came from nowhere", async () => {
    // Arrange & Act
    await open();

    // Assert
    expect(screen.getByRole("link", { name: "Go to Forms" })).toBeTruthy();
    expect(screen.queryByText("Continue")).toBeNull();
  });
});
