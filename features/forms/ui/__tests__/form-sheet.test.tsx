import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import type { Form } from "@/types";
import { getFormAction } from "../../application/actions/get-form.action";
import FormSheet from "../form-sheet";

vi.mock("../../application/actions/get-form.action", () => ({
  getFormAction: vi.fn(),
}));

const PUBLISHED = "2026-12-20T10:00:00Z";
const listed = {
  id: "1001",
  name: "Customer feedback",
  isEnabled: true,
  isPublic: true,
  createdAt: new Date("2026-12-01T10:00:00Z"),
} as Form;

const openSheet = (snapshot: Partial<Form>, fresh: Partial<Form>) => {
  vi.mocked(getFormAction).mockResolvedValue(
    Result.success({ ...listed, ...fresh }),
  );
  render(
    <FormSheet
      open
      onOpenChange={vi.fn()}
      selectedForm={{ ...listed, ...snapshot }}
    />,
  );
};

describe("FormSheet share link", () => {
  it("is left out while the form is not published", async () => {
    // Arrange & Act
    openSheet({ publishedAt: null }, { publishedAt: null });

    // Assert
    expect(await screen.findByText("Not published yet")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Share link" })).toBeNull();
  });

  it("comes when the form was published after the list was read", async () => {
    // Arrange & Act
    openSheet({ publishedAt: null }, { publishedAt: PUBLISHED });

    // Assert
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: "Share link" }).getAttribute("href"),
      ).toBe("/share/1001"),
    );
  });

  it("stays for a form from an API of 0.9.5, which sends no publish date", async () => {
    // Arrange & Act
    openSheet({}, {});

    // Assert
    expect(await screen.findByText("Open")).toBeDefined();
    expect(screen.getByRole("link", { name: "Share link" })).toBeDefined();
  });
});

describe("FormSheet version", () => {
  const live = {
    publishedAt: "2024-03-12T10:00:00Z",
    publishedBy: "501",
    activeNumber: 2,
    draftModifiedAt: null,
  };

  it("names the publisher once the form is read again", async () => {
    // Arrange & Act
    openSheet(live, { ...live, publishedByName: "Ana Petrova" });

    // Assert
    expect(await screen.findByText(/by Ana Petrova/)).toBeDefined();
  });

  it("claims a publish without a name when that read fails", async () => {
    // Arrange
    vi.mocked(getFormAction).mockResolvedValue(Result.error("Down"));

    // Act
    render(
      <FormSheet
        open
        onOpenChange={vi.fn()}
        selectedForm={{ ...listed, ...live }}
      />,
    );

    // Assert
    expect(
      await screen.findByText(/^Published Mar 12, 10:00 AM/),
    ).toBeDefined();
    expect(screen.queryByText(/Live since/)).toBeNull();
  });
});
