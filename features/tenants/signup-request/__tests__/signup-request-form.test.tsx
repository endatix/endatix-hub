import { screen } from "@testing-library/react";
import { renderWithBrand } from "@/test/render-with-brand";
import { describe, expect, it, vi } from "vitest";
import { SignupRequestForm } from "../ui/signup-request-form";

const posthog = vi.hoisted(() => ({
  get_distinct_id: vi.fn(() => "anon-1"),
  get_session_id: vi.fn(() => "sess-1"),
  setPersonProperties: vi.fn(),
  capture: vi.fn(),
}));

vi.mock("posthog-js/react", () => ({
  usePostHog: () => null,
}));

vi.mock("../submit-signup-request.action", () => ({
  submitSignupRequestAction: vi.fn(),
}));

describe("SignupRequestForm", () => {
  it("leaves PostHog id fields empty when the client is absent", () => {
    // Act
    renderWithBrand(
      <SignupRequestForm intro="Request access to an Endatix workspace." />,
    );

    // Assert
    const distinctId = document.querySelector<HTMLInputElement>(
      "input[name='postHogDistinctId']",
    );
    const sessionId = document.querySelector<HTMLInputElement>(
      "input[name='postHogSessionId']",
    );
    expect(distinctId?.value).toBe("");
    expect(sessionId?.value).toBe("");
    expect(posthog.get_distinct_id).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Request workspace" }),
    ).toBeTruthy();
  });

  it("puts the Terms box inside the form, before the button", () => {
    // Act
    renderWithBrand(
      <SignupRequestForm intro="Request access.">
        <input type="checkbox" name="acceptedTermsNumber" />
      </SignupRequestForm>,
    );

    // Assert
    const box = screen.getByRole("checkbox");
    const button = screen.getByRole("button", { name: "Request workspace" });
    expect(box.closest("form")).toBe(button.closest("form"));
    expect(
      box.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
