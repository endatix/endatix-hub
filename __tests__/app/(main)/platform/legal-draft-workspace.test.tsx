import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LegalDraftWorkspace } from "@/app/(main)/platform/_components/legal-draft-workspace";
import { clearDraftsForTests } from "@/features/legal/edit-draft/draft-autosave";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";

vi.mock("@/features/legal/edit-draft/save-draft.action", () => ({
  saveLegalDraftAction: vi.fn(),
}));

function show(kind: LegalDocumentKind, supportSession = false) {
  clearDraftsForTests();
  const document: LegalDocumentDetail = {
    kind,
    version: "4",
    required: false,
    publishedNumber: 1,
    draftMarkdown: "Text",
    hasUnpublishedChanges: true,
    current: null,
  };
  render(
    <LegalDraftWorkspace
      kind={kind}
      document={document}
      supportSession={supportSession}
    />,
  );
}

const publish = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "Publish…" });

describe("a legal document's workspace", () => {
  it("offers history, publishing and Required on Terms", () => {
    // Arrange & Act
    show("terms");

    // Assert
    expect(screen.getByRole("button", { name: "History" })).toBeDefined();
    expect(publish().disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>("switch").disabled).toBe(false);
  });

  it("has no Required switch on the Privacy notice", () => {
    // Arrange & Act
    show("privacy");

    // Assert
    expect(screen.queryByRole("switch")).toBeNull();
    expect(publish().disabled).toBe(false);
  });

  it("lets a support session write, but not publish or require", () => {
    // Arrange & Act
    show("terms", true);

    // Assert
    expect(publish().disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("switch").disabled).toBe(true);
    expect(screen.getAllByText(/support session/)).toHaveLength(2);
    expect(screen.getByRole<HTMLTextAreaElement>("textbox").disabled).toBe(
      false,
    );
  });
});
