import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Result } from "@/lib/result";
import { acceptTerms } from "../../accept-terms.action";
import { AcceptTermsForm } from "../accept-terms-form";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));

vi.mock("../../accept-terms.action", () => ({ acceptTerms: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

const acceptMock = vi.mocked(acceptTerms);

function renderForm(number = 3) {
  return render(<AcceptTermsForm number={number} returnUrl="/forms/42" />);
}

describe("AcceptTermsForm", () => {
  beforeEach(() => vi.clearAllMocks());

  it("offers one button and no checkbox", () => {
    renderForm();

    expect(
      screen.getByRole("button", { name: "Accept for your organization" }),
    ).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("accepts the shown version and keeps the return page", async () => {
    acceptMock.mockReturnValue(new Promise(() => {}));
    renderForm();

    fireEvent.click(screen.getByRole("button"));

    await waitFor(() =>
      expect(acceptMock).toHaveBeenCalledWith({
        number: 3,
        returnUrl: "/forms/42",
      }),
    );
    expect(screen.getByRole("button").hasAttribute("disabled")).toBe(true);
  });

  it("explains a stale version and re-reads the current one", async () => {
    acceptMock.mockResolvedValue(
      Result.error("stale", undefined, "terms_stale"),
    );
    const { rerender } = renderForm();

    fireEvent.click(screen.getByRole("button"));

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    rerender(<AcceptTermsForm number={4} returnUrl="/forms/42" />);
    expect(screen.getByRole("alert").textContent).toContain(
      "The Terms changed while you were reading",
    );
  });

  it("shows a failure", async () => {
    acceptMock.mockResolvedValue(
      Result.error("Could not record the acceptance. Try again."),
    );
    renderForm();

    fireEvent.click(screen.getByRole("button"));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Could not record the acceptance. Try again.",
    );
  });
});
