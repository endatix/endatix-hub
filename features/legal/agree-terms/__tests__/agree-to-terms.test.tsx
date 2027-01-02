import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useActionState } from "react";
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
        number={terms.number}
        productName="Acme Forms"
        privacyHref={privacyHref}
      >
        <p>{terms.markdown}</p>
      </AgreeToTerms>
    </form>
  );
}

const box = () =>
  screen.getByRole("checkbox", { name: /I agree to the Acme Forms Terms/ });
const disclosure = () =>
  screen.getByText(/^Read the Terms of Use/).closest("details");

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

  it("shows what it will send after a failed submit, and keeps what was typed", async () => {
    function FailingForm() {
      const [email, action] = useActionState(
        async (_: string, data: FormData) => String(data.get("email")),
        "",
      );
      return (
        <form aria-label="sign up" action={action}>
          <input aria-label="email" name="email" defaultValue={email} />
          <AgreeToTerms number={2} productName="Acme Forms">
            text
          </AgreeToTerms>
          <button type="submit">Send</button>
        </form>
      );
    }
    render(<FailingForm />);
    const form = screen.getByRole<HTMLFormElement>("form");
    fireEvent.change(screen.getByLabelText("email"), {
      target: { value: "jane@example.com" },
    });
    fireEvent.click(box());

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });

    expect(new FormData(form).get("email")).toBe("jane@example.com");
    // React resets the form after its action: the visitor ticks again.
    expect(isTicked()).toBe(false);
    expect(new FormData(form).has("acceptedTermsNumber")).toBe(false);
  });
});
