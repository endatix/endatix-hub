import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DraftAutosave } from "@/features/legal/edit-draft/draft-autosave";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import { Result } from "@/lib/result";
import { readLegalVersionAction } from "../../shared/read-legal-version.action";
import {
  checkPublicationAction,
  publishLegalDraftAction,
} from "../publish-draft.action";
import { PublishButton } from "../ui/publish-button";
// Loaded up front: on a busy runner the dialog's first lazy load outlasts the wait for it.
import "../ui/publish-dialog";

vi.mock("../../shared/read-legal-version.action", () => ({
  readLegalVersionAction: vi.fn(),
}));
vi.mock("../publish-draft.action", () => ({
  publishLegalDraftAction: vi.fn(),
  checkPublicationAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const publish = vi.mocked(publishLegalDraftAction);
const check = vi.mocked(checkPublicationAction);
const save = vi.fn();

function draft(
  changes: Partial<LegalDocumentDetail> = {},
): LegalDocumentDetail {
  return {
    kind: "terms",
    version: "4",
    required: false,
    publishedNumber: 1,
    draftMarkdown: "New text",
    hasUnpublishedChanges: true,
    current: {
      number: 1,
      change: "material",
      textHash: "a",
      publishedAt: "2026-01-01T00:00:00Z",
      effectiveAt: "2026-01-01T00:00:00Z",
      publishedByUserId: "7",
    },
    ...changes,
  };
}

const published = (document: LegalDocumentDetail) =>
  Result.success({
    status: "published" as const,
    document: {
      ...document,
      version: "5",
      publishedNumber: 2,
      hasUnpublishedChanges: false,
    },
  });

async function open(
  document = draft(),
  kind: LegalDocumentKind = "terms",
  owner = new DraftAutosave(document, save),
) {
  render(<PublishButton kind={kind} draft={owner} document={document} />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Publish…" }));
  });
  await screen.findByRole("dialog");
  return owner;
}

const confirm = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: /^Publish v/ });
const choose = (name: RegExp) =>
  fireEvent.click(screen.getByRole("radio", { name }));
const word = () => screen.getByRole<HTMLInputElement>("textbox");
const typeWord = (value = "Terms") =>
  fireEvent.change(word(), { target: { value } });
const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
  });

async function ready() {
  await open();
  choose(/minor/i);
  typeWord();
}

describe("publishing from the editor", () => {
  beforeEach(() => {
    vi.mocked(readLegalVersionAction).mockResolvedValue(
      Result.success({ markdown: "Old text" } as never),
    );
    publish.mockResolvedValue(published(draft()));
  });

  it("shows what changed and asks for the kind of change and the word", async () => {
    // Arrange
    await open();
    const dialog = screen.getByRole("dialog");

    // Act
    const atFirst = confirm().disabled;
    choose(/minor/i);
    const withoutWord = confirm().disabled;
    typeWord();
    await click(confirm());

    // Assert
    expect(dialog.textContent).toContain("Old text");
    expect(dialog.textContent).toContain("New text");
    expect([atFirst, withoutWord]).toEqual([true, true]);
    expect(publish).toHaveBeenCalledExactlyOnceWith("terms", {
      change: "minor",
      effectiveAt: undefined,
      version: "4",
      publishedNumber: 1,
      markdown: "New text",
    });
  });

  it("asks no word for the Privacy notice", async () => {
    // Arrange
    await open(draft({ kind: "privacy" }), "privacy");

    // Act
    choose(/minor/i);

    // Assert
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(confirm().disabled).toBe(false);
  });

  it("needs a date with 30 days' notice for a material change to Terms", async () => {
    // Arrange
    await open();
    choose(/material/i);
    typeWord();
    const date = screen.getByLabelText<HTMLInputElement>("Takes effect");

    // Act
    const withoutDate = confirm().disabled;
    fireEvent.change(date, { target: { value: date.min } });
    await click(confirm());

    // Assert
    expect(withoutDate).toBe(true);
    const sent = publish.mock.calls[0][1];
    expect(Date.parse(sent.effectiveAt ?? "")).toBeGreaterThan(
      Date.now() + 30 * 24 * 60 * 60 * 1000,
    );
  });

  it.each([
    ["a minor change to Terms", "terms", /minor/i],
    ["a material change to Privacy", "privacy", /material/i],
  ] as const)("asks for no date for %s", async (_case, kind, change) => {
    // Arrange
    await open(draft({ kind }), kind);

    // Act
    choose(change);

    // Assert
    expect(screen.queryByLabelText("Takes effect")).toBeNull();
    expect(screen.getByText("Takes effect at once.")).toBeTruthy();
  });

  it("says a change without notice waits for a scheduled version", async () => {
    // Arrange
    const current = {
      ...draft().current!,
      effectiveAt: "2999-01-01T00:00:00Z",
    };
    await open(draft({ current }));

    // Act
    choose(/minor/i);

    // Assert
    expect(screen.getByText("Takes effect together with v1.")).toBeTruthy();
  });

  it("asks no kind of change for the first version", async () => {
    // Arrange
    await open(draft({ publishedNumber: 0, current: null }));

    // Act
    typeWord();
    await click(confirm());

    // Assert
    expect(screen.queryByRole("radio")).toBeNull();
    expect(publish.mock.calls[0][1]).toMatchObject({ change: "material" });
    expect(readLegalVersionAction).not.toHaveBeenCalled();
  });

  it("saves the unsaved text before it is reviewed", async () => {
    // Arrange
    const owner = new DraftAutosave(draft(), save);
    save.mockResolvedValue({
      status: "saved",
      document: draft({ version: "5", draftMarkdown: "Newest" }),
    });
    owner.edit("Newest");

    // Act
    await open(draft(), "terms", owner);
    choose(/minor/i);
    typeWord();
    await click(confirm());

    // Assert
    expect(publish.mock.calls[0][1]).toMatchObject({
      version: "5",
      markdown: "Newest",
    });
  });

  it("publishes nothing when the latest text cannot be saved", async () => {
    // Arrange
    const owner = new DraftAutosave(draft(), save);
    save.mockRejectedValue(new TypeError("offline"));
    owner.edit("Newest");

    // Act
    await open(draft(), "terms", owner);

    // Assert
    expect(screen.getByRole("alert").textContent).toContain("not saved");
    expect(screen.queryByRole("button", { name: /^Publish v/ })).toBeNull();
  });

  it("publishes nothing on Cancel", async () => {
    // Arrange
    await ready();

    // Act
    await click(screen.getByRole("button", { name: "Cancel" }));

    // Assert
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(publish).not.toHaveBeenCalled();
  });

  it("sends one publish for a double click and cannot be cancelled meanwhile", async () => {
    // Arrange
    await ready();
    publish.mockReturnValue(new Promise(() => {}));
    const button = confirm();

    // Act
    await click(button);
    await click(button);

    // Assert
    expect(publish).toHaveBeenCalledOnce();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Cancel" })
        .disabled,
    ).toBe(true);
  });

  it("can send the same attempt again when nothing was published", async () => {
    // Arrange
    await ready();
    publish.mockResolvedValueOnce(
      Result.success({ status: "unconfirmed", document: draft() }),
    );

    // Act
    await click(confirm());
    const notice = screen.getByRole("alert").textContent;
    await click(confirm());

    // Assert
    expect(notice).toContain("has not confirmed the publish");
    expect(publish.mock.calls[1]).toEqual(publish.mock.calls[0]);
  });

  it("asks for a new review when the draft moved", async () => {
    // Arrange
    await ready();
    publish.mockResolvedValueOnce(
      Result.success({
        status: "changed",
        document: draft({ version: "6", draftMarkdown: "Theirs" }),
      }),
    );

    // Act
    await click(confirm());

    // Assert
    expect(screen.getByRole("alert").textContent).toContain("Review it again");
    expect(screen.getByRole("dialog").textContent).toContain("Theirs");
    expect(word().value).toBe("");
    expect(publish).toHaveBeenCalledOnce();
  });

  it("says so when another publish won", async () => {
    // Arrange
    await ready();
    publish.mockResolvedValueOnce(
      Result.success({
        status: "overtaken",
        number: 2,
        document: draft({ version: "5", publishedNumber: 2 }),
      }),
    );

    // Act
    await click(confirm());

    // Assert
    expect(screen.getByRole("alert").textContent).toContain("v2");
    expect(screen.queryByRole("button", { name: /^Publish v/ })).toBeNull();
  });

  it("checks, without publishing again, when the answer never arrived", async () => {
    // Arrange
    await ready();
    publish.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    check.mockResolvedValue(published(draft()));

    // Act
    await click(confirm());
    await click(screen.getByRole("button", { name: "Check again" }));

    // Assert
    expect(check).toHaveBeenCalledExactlyOnceWith(
      "terms",
      publish.mock.calls[0][1],
    );
    expect(publish).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names its own version when a later one followed the lost publish", async () => {
    // Arrange
    await ready();
    publish.mockResolvedValueOnce(
      Result.success({
        status: "published",
        document: draft({ version: "7", publishedNumber: 3 }),
      }),
    );

    // Act
    await click(confirm());

    // Assert
    expect(toast.success).toHaveBeenLastCalledWith("Published v2");
  });

  it("cannot be opened with nothing to publish or with a reason against it", () => {
    // Arrange
    const unchanged = draft({ hasUnpublishedChanges: false });

    // Act
    render(
      <>
        <PublishButton
          kind="terms"
          draft={new DraftAutosave(unchanged, save)}
          document={unchanged}
        />
        <PublishButton
          kind="terms"
          draft={new DraftAutosave(draft(), save)}
          document={draft()}
          disabledReason="Not in a support session."
        />
      </>,
    );

    // Assert
    const buttons = screen.getAllByRole<HTMLButtonElement>("button", {
      name: "Publish…",
    });
    expect(buttons.map((button) => button.disabled)).toEqual([true, true]);
    expect(screen.getByText("Not in a support session.")).toBeDefined();
  });
});
