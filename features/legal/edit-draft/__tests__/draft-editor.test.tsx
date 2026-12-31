import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import type { LegalDocumentDetail } from "@/lib/endatix-api/legal/types";
import { AUTOSAVE_DELAY_MS, clearDraftsForTests } from "../draft-autosave";
import { saveLegalDraftAction } from "../save-draft.action";
import { DraftEditor } from "../ui/draft-editor";

vi.mock("../save-draft.action", () => ({ saveLegalDraftAction: vi.fn() }));

function document(version: string, draftMarkdown: string): LegalDocumentDetail {
  return {
    kind: "terms",
    version,
    required: false,
    publishedNumber: 0,
    draftMarkdown,
    hasUnpublishedChanges: true,
    current: null,
  };
}

function published(number: number, effectiveAt: string) {
  return {
    publishedNumber: number,
    current: {
      number,
      change: "material",
      textHash: "a",
      publishedAt: effectiveAt,
      effectiveAt,
      publishedByUserId: "7",
    },
  } as const;
}

const textbox = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: /markdown/i });
const type = (text: string) =>
  fireEvent.change(textbox(), { target: { value: text } });
const settle = () => act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS));
const open = (draft = document("1", "Old")) =>
  render(<DraftEditor kind="terms" document={draft} />);
const save = vi.mocked(saveLegalDraftAction);

describe("DraftEditor", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearDraftsForTests();
    save.mockImplementation(async (_kind, markdown) =>
      Result.success({
        status: "saved",
        document: document("2", markdown),
      }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("previews the Markdown as it is typed and saves it", async () => {
    open();

    type("## Who we are");

    expect(screen.getByRole("heading", { name: "Who we are" })).toBeTruthy();
    await settle();
    expect(save).toHaveBeenCalledWith("terms", "## Who we are", "1");
    expect(screen.getByRole("status").textContent).toBe("Saved");
  });

  it.each([
    ["Draft", { publishedNumber: 0, current: null }],
    ["Published v2", published(2, "2020-01-01T00:00:00Z")],
    ["Scheduled v3", published(3, "2999-01-01T00:00:00Z")],
  ])("shows the document as %s", (label, state) => {
    open({ ...document("1", "Old"), ...state });

    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText("Unpublished changes")).toBeTruthy();
  });

  it("keeps the text and offers the way out when another admin changed the draft", async () => {
    // Arrange
    save.mockResolvedValueOnce(
      Result.success({
        status: "conflict",
        document: document("2", "Their words"),
      }),
    );
    open();

    // Act
    type("My words");
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));

    // Assert
    expect(screen.getByRole("alert").textContent).toContain(
      "changed since you opened it",
    );
    expect(textbox().value).toBe("My words");
    expect(
      screen.getByRole("region", { name: /compared with yours/ }).textContent,
    ).toContain("Their words");
    fireEvent.click(screen.getByRole("button", { name: "Use their text" }));
    expect(textbox().value).toBe("Their words");
    fireEvent.click(screen.getByRole("button", { name: "Put my text back" }));
    expect(textbox().value).toBe("My words");
  });

  it("says the text is not saved and retries when the connection returns", async () => {
    // Arrange
    save.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    open();

    // Act
    type("Offline words");
    await settle();

    // Assert
    expect(screen.getByRole("status").textContent).toContain("Not saved");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByRole("status").textContent).toBe("Saved");
  });

  it("warns before the tab is closed with unsaved text", () => {
    open();
    const clean = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(clean);
    type("Unsaved");
    const dirty = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirty);

    expect(clean.defaultPrevented).toBe(false);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it("saves on leaving, and returning shows that text rather than the stale page", async () => {
    // Arrange
    const first = open();

    // Act
    type("Left early");
    await act(async () => first.unmount());
    open();

    // Assert
    expect(save).toHaveBeenCalledWith("terms", "Left early", "1");
    expect(textbox().value).toBe("Left early");
  });

  it("still warns and retries after the admin left with text the server does not have", async () => {
    // Arrange
    save.mockRejectedValue(new TypeError("Failed to fetch"));
    const page = open();
    type("Kept here");
    await act(async () => page.unmount());

    // Act
    const closing = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(closing);
    save.mockClear();
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });

    // Assert
    expect(closing.defaultPrevented).toBe(true);
    expect(save).toHaveBeenCalledWith("terms", "Kept here", "1");
  });
});
