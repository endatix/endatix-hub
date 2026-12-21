import { render, screen } from "@testing-library/react";
import type { Route } from "next";
import { describe, expect, it, vi } from "vitest";
import { TermsReviewView } from "../terms-review-view";

vi.mock("../../accept-terms.action", () => ({ acceptTerms: vi.fn() }));

const terms = {
  kind: "terms",
  number: 4,
  change: "material",
  textHash: "cd34",
  publishedAt: "2026-12-20T10:00:00Z",
  effectiveAt: "2027-02-01T12:00:00Z",
  markdown: "# Terms of Service\n\nYou may act for your organization.",
} as const;

function renderReview(action: "accept" | "accepted" | "admin-only") {
  return render(
    <TermsReviewView
      terms={terms}
      action={action}
      returnUrl={"/forms/42" as Route}
    />,
  );
}

describe("TermsReviewView", () => {
  it("offers the accept button when the organization has Terms to accept", () => {
    renderReview("accept");

    expect(
      screen.getByRole("button", { name: "Accept for your organization" }),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Back to work" })).toBeNull();
  });

  it("says there is nothing to accept once the organization accepted", () => {
    renderReview("accepted");

    expect(screen.getByRole("status").textContent).toContain(
      "Your organization has nothing to accept.",
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Back to work" }).getAttribute("href"),
    ).toBe("/forms/42");
  });

  it("tells a member that only an organization admin can accept", () => {
    renderReview("admin-only");

    expect(screen.getByRole("status").textContent).toContain(
      "Only an organization admin can accept the Terms.",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the Terms text in a focusable region", () => {
    renderReview("accepted");

    const text = screen.getByRole("region", { name: "Terms text" });
    expect(text.getAttribute("tabindex")).toBe("0");
    expect(text.textContent).toContain("You may act for your organization.");
  });
});
