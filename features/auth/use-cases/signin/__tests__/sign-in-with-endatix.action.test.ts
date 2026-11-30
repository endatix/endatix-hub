import { expect, it, vi } from "vitest";
import { InvalidCredentialsError } from "@/features/auth/infrastructure/providers";
import { signInWithEndatixAction } from "../sign-in-with-endatix.action";

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }));
vi.mock("@/auth", () => ({ signIn }));

it.each(["invalid-email", "person@example.test"])(
  "returns only public fields when native sign-in fails for %s", async email => {
    // Arrange
    const password = "fixture-only-password";
    const returnUrl = `/oauth/consent/${"i".repeat(43)}`;
    const form = new FormData();
    form.set("email", email);
    form.set("password", password);
    form.set("returnUrl", returnUrl);
    signIn.mockRejectedValue(new InvalidCredentialsError());

    // Act
    const state = await signInWithEndatixAction({ isSuccess: undefined }, form);

    // Assert
    expect(state.isSuccess).toBe(false);
    expect(state.data).toEqual({ email, returnUrl });
    expect(JSON.stringify(state)).not.toContain(password);
    if (email === "invalid-email") {
      expect(state.errors?.email).toContain("Please enter a valid email.");
      expect(signIn).not.toHaveBeenCalled();
    } else {
      expect(state.formErrors).toContain("The supplied credentials are invalid");
      expect(signIn).toHaveBeenCalledWith("endatix", { email, password, redirectTo: returnUrl });
    }
  },
);
