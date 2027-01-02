import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { AgreeToTerms } from "../ui/agree-to-terms";

const TERMS = { number: 2, markdown: "Second version text." };

function renderBox(
  terms = TERMS,
  privacyHref: string | undefined = "/privacy",
) {
  return (
    <form aria-label="sign up">
      <AgreeToTerms
        terms={terms}
        productName="Acme Forms"
        privacyHref={privacyHref}
      />
    </form>
  );
}

const box = () =>
  screen.getByRole("checkbox", { name: /I agree to the Acme Forms Terms/ });
const disclosure = () =>
  screen.getByText("Read the Terms of Use").closest("details");

const isTicked = () => box().getAttribute("aria-checked") === "true";
const isOpen = () => disclosure()?.hasAttribute("open");

describe("AgreeToTerms", () => {
  beforeEach(() => stubResizeObserver());

  it("starts unticked and blocks sending until ticked", () => {
    render(renderBox());
    const form = screen.getByRole<HTMLFormElement>("form");

    expect(isTicked()).toBe(false);
    expect(form.checkValidity()).toBe(false);

    fireEvent.click(box());

    expect(form.checkValidity()).toBe(true);
    expect(new FormData(form).get("acceptedTermsNumber")).toBe("2");
  });

  it("shows the text and links the Privacy notice in a new tab", () => {
    render(renderBox());

    expect(screen.getByText("Second version text.")).toBeTruthy();
    expect(isOpen()).toBe(false);
    expect(
      screen
        .getByRole("link", { name: /Privacy notice/ })
        .getAttribute("target"),
    ).toBe("_blank");
  });

  it("leaves out the Privacy notice link when there is none", () => {
    render(renderBox(TERMS, ""));

    expect(screen.queryByRole("link", { name: /Privacy/ })).toBeNull();
  });

  it("unticks and opens the new text when a new version arrives", () => {
    const { rerender } = render(renderBox());
    fireEvent.click(box());

    rerender(renderBox({ number: 3, markdown: "Third version text." }));

    expect(isTicked()).toBe(false);
    expect(screen.getByText("Third version text.")).toBeTruthy();
    expect(isOpen()).toBe(true);
  });
});
