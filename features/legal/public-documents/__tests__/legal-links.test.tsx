import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { LegalLinks } from "../ui/legal-links";

const { readLegalLinks } = vi.hoisted(() => ({ readLegalLinks: vi.fn() }));

vi.mock("../read-legal-links.server", () => ({ readLegalLinks }));

describe("LegalLinks", () => {
  it("opens each link in a new tab", async () => {
    readLegalLinks.mockResolvedValue({ terms: "/terms", privacy: "/privacy" });

    render(await LegalLinks());

    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/terms",
      "/privacy",
    ]);
    expect(
      links.every((link) => link.getAttribute("target") === "_blank"),
    ).toBe(true);
  });

  it("shows nothing when there is no link", async () => {
    readLegalLinks.mockResolvedValue({});

    await expect(LegalLinks()).resolves.toBeNull();
  });
});
