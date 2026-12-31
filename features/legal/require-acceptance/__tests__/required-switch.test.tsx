import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DraftAutosave } from "@/features/legal/edit-draft/draft-autosave";
import type { LegalDocumentDetail } from "@/lib/endatix-api/legal/types";
import { Result } from "@/lib/result";
import { setTermsRequiredAction } from "../set-required.action";
import { RequiredSwitch } from "../ui/required-switch";

vi.mock("../set-required.action", () => ({ setTermsRequiredAction: vi.fn() }));

const set = vi.mocked(setTermsRequiredAction);

const terms = (
  changes: Partial<LegalDocumentDetail> = {},
): LegalDocumentDetail => ({
  kind: "terms",
  version: "4",
  required: false,
  publishedNumber: 1,
  draftMarkdown: "Text",
  hasUnpublishedChanges: false,
  current: null,
  ...changes,
});

function show(document = terms(), disabledReason?: string) {
  const draft = new DraftAutosave(document, vi.fn());
  render(
    <RequiredSwitch
      draft={draft}
      document={document}
      disabledReason={disabledReason}
    />,
  );
  return draft;
}

const toggle = () => screen.getByRole<HTMLButtonElement>("switch");
const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
  });
const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
async function ask() {
  await click(toggle());
  await screen.findByRole("alertdialog");
}
const typeWord = () =>
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Terms" },
  });

describe("the Required switch", () => {
  beforeEach(() => {
    set.mockResolvedValue(
      Result.success({ document: terms({ required: true, version: "5" }) }),
    );
  });

  it("asks for the word before Terms are required", async () => {
    // Arrange
    const draft = show();

    // Act
    await ask();
    const withoutWord = button("Require Terms").disabled;
    typeWord();
    await click(button("Require Terms"));

    // Assert
    expect(withoutWord).toBe(true);
    expect(set).toHaveBeenCalledExactlyOnceWith(true, "4");
    expect(draft.snapshot().document.required).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("changes nothing on Cancel", async () => {
    // Arrange
    show();
    await ask();

    // Act
    await click(button("Cancel"));

    // Assert
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(set).not.toHaveBeenCalled();
  });

  it("switches off without the word, once", async () => {
    // Arrange
    show(terms({ required: true }));
    set.mockReturnValue(new Promise(() => {}));

    // Act
    await click(toggle());
    await click(toggle());

    // Assert
    expect(set).toHaveBeenCalledExactlyOnceWith(false, "4");
    expect(toggle().disabled).toBe(true);
  });

  it("says why nothing was switched", async () => {
    // Arrange
    show(terms({ required: true }));
    set.mockResolvedValue(
      Result.success({ document: terms(), message: "It changed meanwhile." }),
    );

    // Act
    await click(toggle());

    // Assert
    expect(screen.getByRole("alert").textContent).toBe("It changed meanwhile.");
  });

  it("waits for a first version", () => {
    // Arrange & Act
    show(terms({ publishedNumber: 0 }));

    // Assert
    expect(toggle().disabled).toBe(true);
    expect(screen.getByText(/Publish a first version/)).toBeDefined();
  });

  it("stays off limits with a reason against it", () => {
    // Arrange & Act
    show(terms(), "Not in a support session.");

    // Assert
    expect(toggle().disabled).toBe(true);
    expect(screen.getByText("Not in a support session.")).toBeDefined();
  });
});
