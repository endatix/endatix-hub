import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { checkDraft } from "../../publish-form/check-run";
import {
  loadDetails,
  StatusPopover,
  type StatusFacts,
} from "../status-popover";

// The real `useDraftCheck` runs: only the request is faked.
vi.mock("../../publish-form/check-run", () => ({ checkDraft: vi.fn() }));
vi.mock("../../publish-form/use-draft-changes", () => ({
  useDraftChanges: () => ({ state: { step: "loading" }, readAgain: vi.fn() }),
}));

const facts: StatusFacts = {
  owner: { formId: "1" } as StatusFacts["owner"],
  head: {
    version: "3",
    activeNumber: 3,
    hasUnpublishedChanges: true,
    lastModifiedAt: "2026-01-05T14:32:00Z",
  } as FormDraft,
  isUnsaved: false,
  isNeverPublished: false,
  canPublish: true,
};

const signals: AbortSignal[] = [];
const passed = { status: "completed", checks: [] } as never;

const trigger = () => screen.getByRole("button", { name: "Status details" });
async function open() {
  await act(async () => {
    fireEvent.click(trigger());
  });
  await screen.findByText("Checks", { selector: "dt" });
}
const close = () =>
  act(async () => {
    fireEvent.keyDown(trigger(), { key: "Escape" });
  });

beforeAll(async () => {
  await loadDetails();
});

beforeEach(() => {
  signals.length = 0;
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  vi.mocked(checkDraft).mockImplementation(({ signal }) => {
    signals.push(signal);
    return new Promise(() => {});
  });
  render(<StatusPopover text="Saved" isSaved {...facts} />);
});

describe("the check in the status details", () => {
  it("stops when they close, and starts once more when they open again", async () => {
    // Arrange
    await open();

    // Act
    await close();

    // Assert
    expect(signals.map((signal) => signal.aborted)).toEqual([true]);
    await open();
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
  });

  it("is not run again after it answered", async () => {
    // Arrange
    vi.mocked(checkDraft).mockResolvedValue(passed);
    await open();

    // Act
    await close();
    await open();

    // Assert
    expect(checkDraft).toHaveBeenCalledOnce();
  });

  it("is retried once when a retry was cut off by closing", async () => {
    // Arrange: no answer, then a retry that the closing cuts off.
    vi.mocked(checkDraft).mockResolvedValueOnce(undefined);
    await open();
    await close();
    await open();
    await close();

    // Act
    await open();

    // Assert
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
    expect(checkDraft).toHaveBeenCalledTimes(3);
  });
});
