import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import SignInPage from "@/app/(auth)/signin/page";
import { renderWithBrand } from "@/test/render-with-brand";

vi.mock("@/auth", () => ({
  auth: async () => null,
  authPresentation: [
    { id: "endatix", signInLabel: "Sign in with email" },
    { id: "external", signInLabel: "Sign in with external provider" },
  ],
}));

it.each(["/device", `/oauth/consent/${"i".repeat(43)}`])(
  "offers only native sign-in and preserves the return to %s",
  async returnUrl => {
    // Arrange & Act
    const { container } = renderWithBrand(await SignInPage({ searchParams: Promise.resolve({ returnUrl }) }));

    // Assert
    expect(screen.getByRole("button", { name: "Sign in with email" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign in with external provider" })).toBeNull();
    expect(container.querySelector<HTMLInputElement>('input[name="returnUrl"]')?.value).toBe(returnUrl);
  },
);

it("keeps the configured external option for ordinary sign-in", async () => {
  // Arrange & Act
  renderWithBrand(await SignInPage({ searchParams: Promise.resolve({ returnUrl: undefined }) }));

  // Assert
  expect(screen.getByRole("button", { name: "Sign in with external provider" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Sign in with email" })).toBeTruthy();
});
