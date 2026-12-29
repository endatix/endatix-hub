import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { DraftConflictDialog } from "../draft-conflict-dialog";

const theirs = (userId: string | undefined, name?: string): FormDraft => ({
  version: "9",
  contentHash: "a",
  jsonData: "{}",
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: true,
  lastModifiedBy: { kind: "user", userId },
  lastModifiedByName: name,
});
const show = (draft: FormDraft, myUserId: string | undefined, canKeep = true) =>
  render(
    <DraftConflictDialog
      myUserId={myUserId}
      conflict={{
        isOpen: true,
        mineAt: undefined,
        theirsAt: undefined,
        problem: undefined,
        isUnreplayable: false,
        mayFinish: false,
        theirs: draft,
        close: () => {},
        review: () => {},
        loadTheirs: () => undefined,
        keepMine: canKeep ? () => undefined : undefined,
      }}
    />,
  );

describe("DraftConflictDialog", () => {
  afterEach(cleanup);

  it.each([
    [
      "names who saved it",
      theirs("7", "Ada Lovelace"),
      "1",
      /^Ada Lovelace saved this form's draft after you opened it\. Your/,
    ],
    [
      "says Someone without a name",
      theirs("7"),
      "1",
      /^Someone saved this form's draft after you opened it\. Your/,
    ],
    [
      "knows the author's own other tab",
      theirs("1", "Me"),
      "1",
      /^You saved this form's draft in another tab/,
    ],
    [
      "leaves open who it was when it cannot know",
      theirs(undefined),
      undefined,
      /^Someone saved .*, or you saved it in another tab\. Your/,
    ],
  ])("%s", (_, draft, me, text) => {
    // Act
    show(draft, me);

    // Assert
    expect(screen.getByRole("alertdialog").textContent).toContain(
      "Save my version",
    );
    expect(screen.getByText(text)).toBeDefined();
  });

  it("takes a save by the system for nobody's", () => {
    // Act
    show({ ...theirs(undefined), lastModifiedBy: { kind: "system" } }, "1");

    // Assert
    expect(
      screen.getByText(
        /^This form's draft was saved again after you opened it\. Your/,
      ),
    ).toBeDefined();
  });

  it("names them to someone who has no version of their own too", () => {
    // Act
    show(theirs("7", "Ada Lovelace"), "1", false);

    // Assert
    expect(
      screen.getByText(/^Ada Lovelace saved .* Nothing was published\./),
    ).toBeDefined();
  });
});
