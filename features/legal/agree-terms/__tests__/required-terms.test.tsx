import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RequiredTerms } from "../ui/required-terms";

const { readRequiredTerms } = vi.hoisted(() => ({
  readRequiredTerms: vi.fn(),
}));

vi.mock("../read-required-terms.server", () => ({ readRequiredTerms }));
vi.mock("../../public-documents/read-legal-links.server", () => ({
  readLegalLinks: async () => ({ privacy: "/privacy" }),
}));
vi.mock("@/lib/branding/server", () => ({
  getBrand: async () => ({ name: "Acme Forms" }),
}));

describe("RequiredTerms", () => {
  it("renders the box for the Required version", async () => {
    const terms = { number: 2, markdown: "Words." };
    readRequiredTerms.mockResolvedValue(terms);

    const box = await RequiredTerms();

    expect(box?.props).toMatchObject({
      number: 2,
      productName: "Acme Forms",
      privacyHref: "/privacy",
      children: { props: { text: "Words." } },
    });
  });

  it("says so when the question could not be answered", async () => {
    readRequiredTerms.mockResolvedValue("unreadable");

    render((await RequiredTerms()) as React.ReactElement);

    expect(screen.getByRole("status").textContent).toContain(
      "couldn't load the Terms of Use",
    );
  });

  it("renders nothing while no agreement is asked", async () => {
    readRequiredTerms.mockResolvedValue(null);

    await expect(RequiredTerms()).resolves.toBeNull();
  });
});
