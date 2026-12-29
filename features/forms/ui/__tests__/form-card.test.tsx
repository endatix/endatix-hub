import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Form } from "@/types";
import FormCard from "../form-card";

vi.mock("next/link", () => ({
  default: ({
    href,
    prefetch,
    children,
    ...rest
  }: Omit<ComponentProps<"a">, "href"> & {
    href: string | { pathname: string };
    prefetch?: boolean | null;
  }) => (
    <a
      href={typeof href === "string" ? href : href.pathname}
      data-prefetch={String(prefetch)}
      {...rest}
    >
      {children}
    </a>
  ),
}));

vi.mock("@/features/folders/move-to-folder", () => ({
  useMoveToFolder: () => ({ openMoveDialog: vi.fn(), dialogProps: {} }),
  MoveToFolderDialog: () => null,
}));

vi.mock("@/features/forms/ui/delete-form-confirm", () => ({
  DeleteFormConfirm: () => null,
}));

const form = {
  id: "1001",
  name: "Customer feedback",
  isEnabled: true,
  isPublic: false,
  submissionsCount: 3,
} as Form;

const renderCard = (facts: Partial<Form>) =>
  render(
    <FormCard
      form={{ ...form, ...facts }}
      isSelected={false}
      onSaveAsTemplate={vi.fn()}
    />,
  );

describe("FormCard", () => {
  it("does not prefetch the Submissions route, whose metadata checks Hub access", () => {
    // Arrange & Act
    renderCard({});

    // Assert
    const link = screen.getByRole("link", { name: "Submissions" });
    expect(link.getAttribute("href")).toBe("/forms/1001/submissions");
    expect(link.getAttribute("data-prefetch")).toBe("false");
  });

  const PUBLISHED = "2026-12-20T10:00:00Z";

  it.each([
    { name: "open", facts: { publishedAt: PUBLISHED }, says: "Open" },
    {
      name: "closed",
      facts: { publishedAt: PUBLISHED, isEnabled: false },
      says: "Closed",
    },
    {
      name: "never published",
      facts: { publishedAt: null },
      says: "Not published yet",
    },
    {
      name: "never published and off",
      facts: { publishedAt: null, isEnabled: false },
      says: "Not published yet",
    },
    { name: "from an API of 0.9.5", facts: {}, says: "Open" },
    {
      name: "from an API of 0.9.5, and off",
      facts: { isEnabled: false },
      says: "Closed",
    },
  ])("says $says for a form that is $name", ({ facts, says }) => {
    // Arrange & Act
    renderCard(facts);

    // Assert
    const statuses = ["Open", "Closed", "Not published yet"].filter((label) =>
      screen.queryByText(label),
    );
    expect(statuses).toEqual([says]);
  });

  it.each([
    {
      name: "marks a live form with waiting edits",
      facts: { publishedAt: PUBLISHED, hasUnpublishedChanges: true },
      marked: true,
    },
    {
      name: "marks a closed form with waiting edits",
      facts: {
        publishedAt: PUBLISHED,
        hasUnpublishedChanges: true,
        isEnabled: false,
      },
      marked: true,
    },
    {
      name: "does not mark a form without waiting edits",
      facts: { publishedAt: PUBLISHED, hasUnpublishedChanges: false },
      marked: false,
    },
    {
      name: "does not mark a never-published form, where everything is unpublished",
      facts: { publishedAt: null, hasUnpublishedChanges: true },
      marked: false,
    },
    {
      name: "does not mark a form from an API of 0.9.5",
      facts: {},
      marked: false,
    },
  ])("$name", ({ facts, marked }) => {
    // Arrange & Act
    renderCard(facts);

    // Assert
    expect(screen.queryByText("Unpublished changes") !== null).toBe(marked);
  });

  it.each([
    { name: "published", facts: { publishedAt: PUBLISHED }, offered: true },
    { name: "never published", facts: { publishedAt: null }, offered: false },
    { name: "from an API of 0.9.5", facts: {}, offered: true },
  ])(
    "offers the share link when $offered for a form that is $name",
    ({ facts, offered }) => {
      // Arrange & Act
      renderCard(facts);

      // Assert
      const link = screen.queryByRole("link", { name: "Share Link" });
      expect(link !== null).toBe(offered);
    },
  );
});
