import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DraftAutosave } from "@/features/legal/edit-draft/draft-autosave";
import type {
  LegalDocumentDetail,
  LegalVersionEntry,
} from "@/lib/endatix-api/legal/types";
import { Result } from "@/lib/result";
import { readLegalVersionAction } from "../../shared/read-legal-version.action";
import { listLegalVersionsAction } from "../list-versions.action";
import { VersionHistory } from "../ui/version-history";
// Loaded up front: on a busy runner the dialog's first lazy load outlasts the wait for it.
import "../ui/history-dialog";

vi.mock("../list-versions.action", () => ({
  listLegalVersionsAction: vi.fn(),
}));
vi.mock("../../shared/read-legal-version.action", () => ({
  readLegalVersionAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const list = vi.mocked(listLegalVersionsAction);
const read = vi.mocked(readLegalVersionAction);

const entry = (number: number, name: string | null): LegalVersionEntry => ({
  number,
  change: "minor",
  textHash: "h",
  publishedAt: "2026-02-01T12:00:00Z",
  effectiveAt: "2026-03-01T12:00:00Z",
  publishedByUserId: "7",
  publishedByName: name,
});

const page = (items: LegalVersionEntry[], totalPages = 1, at = 1) =>
  Result.success({
    items,
    page: at,
    pageSize: 20,
    totalCount: items.length,
    totalPages,
  } as never);

const terms = (
  changes: Partial<LegalDocumentDetail> = {},
): LegalDocumentDetail => ({
  kind: "terms",
  version: "4",
  required: false,
  publishedNumber: 2,
  draftMarkdown: "Text",
  hasUnpublishedChanges: false,
  current: null,
  ...changes,
});

const save = vi.fn();
const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
  });
const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>("button", { name });

async function open(document = terms(), disabled = false) {
  const draft = new DraftAutosave(document, save);
  render(
    <VersionHistory
      kind="terms"
      draft={draft}
      document={document}
      disabled={disabled}
    />,
  );
  await click(button("History"));
  await screen.findByRole("dialog");
  return draft;
}

const restore = () => click(button("Start a draft from v1"));

describe("the version history", () => {
  beforeEach(() => {
    vi.mocked(toast.success).mockClear();
    list.mockResolvedValue(page([entry(2, "Ada"), entry(1, null)]));
    read.mockResolvedValue(Result.success({ markdown: "First" } as never));
    save.mockImplementation(async (markdown: string) => ({
      status: "saved",
      document: terms({ version: "5", draftMarkdown: markdown }),
    }));
  });

  it("lists every version with who published it", async () => {
    // Act
    await open();

    // Assert
    const text = screen.getByRole("dialog").textContent;
    expect(text).toContain("v2");
    expect(text).toContain("Ada");
    expect(text).toContain("a removed user");
    expect(list).toHaveBeenCalledExactlyOnceWith("terms", 1);
  });

  it("loads the older versions on request", async () => {
    // Arrange
    list
      .mockResolvedValueOnce(page([entry(2, "Ada")], 2))
      .mockResolvedValueOnce(page([entry(1, "Bo")], 2, 2));
    await open();

    // Act
    await click(button("Show older versions"));

    // Assert
    expect(screen.getByRole("dialog").textContent).toContain("Bo");
    expect(screen.queryByRole("button", { name: /older/ })).toBeNull();
  });

  it("starts a draft from a version and saves it", async () => {
    // Arrange
    const draft = await open();

    // Act
    await restore();

    // Assert
    expect(read).toHaveBeenCalledExactlyOnceWith("terms", 1);
    expect(draft.snapshot().text).toBe("First");
    expect(save).toHaveBeenCalledExactlyOnceWith("First", "4");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("warns before it replaces a draft, and Cancel keeps it", async () => {
    // Arrange
    const draft = await open(terms({ hasUnpublishedChanges: true }));

    // Act
    await restore();
    const warning = screen.getByRole("alertdialog").textContent;
    await click(button("Cancel"));

    // Assert
    expect(warning).toContain("replaces your draft");
    expect(draft.snapshot().text).toBe("Text");
    expect(save).not.toHaveBeenCalled();
  });

  it("replaces the draft once the admin says so", async () => {
    // Arrange
    const draft = await open(terms({ hasUnpublishedChanges: true }));

    // Act
    await restore();
    await click(button("Replace draft"));

    // Assert
    expect(draft.snapshot().text).toBe("First");
  });

  it("stays open while a version is loading, so the text cannot change under it", async () => {
    // Arrange
    read.mockReturnValueOnce(new Promise(() => {}));
    await open();
    await restore();

    // Act
    await act(async () => {
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    });

    // Assert
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("keeps the text and says so when the draft conflicts while the version loads", async () => {
    // Arrange
    let answer!: (result: Awaited<ReturnType<typeof read>>) => void;
    read.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    save.mockResolvedValue({
      status: "conflict",
      document: terms({ version: "5", draftMarkdown: "Theirs" }),
    });
    const draft = await open();
    await restore();

    // Act
    await act(async () => {
      draft.edit("Mine");
      draft.flush();
    });
    await act(async () => {
      answer(Result.success({ markdown: "First" } as never));
    });

    // Assert
    expect(draft.snapshot().text).toBe("Mine");
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Someone else");
  });

  it("offers no restore while the draft is in conflict", async () => {
    // Act
    await open(terms(), true);

    // Assert
    expect(button("Start a draft from v1").disabled).toBe(true);
  });

  it("says why the list could not be read", async () => {
    // Arrange
    list.mockResolvedValue(Result.error("Could not load the history."));

    // Act
    await open();

    // Assert
    expect(screen.getByRole("alert").textContent).toContain(
      "Could not load the history.",
    );
    expect(screen.queryByRole("button", { name: /older/ })).toBeNull();
  });
});
