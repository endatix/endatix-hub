import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { useDraftChanges } from "../../publish-form/use-draft-changes";
import { useDraftCheck } from "../../publish-form/use-draft-check";
import {
  loadDetails,
  StatusPopover,
  type StatusFacts,
} from "../status-popover";

vi.mock("../../publish-form/use-draft-changes", () => ({
  useDraftChanges: vi.fn(),
}));
vi.mock("../../publish-form/use-draft-check", () => ({
  useDraftCheck: vi.fn(),
}));

const head = (changes: Partial<FormDraft> = {}) =>
  ({
    version: "3",
    baselineToken: undefined,
    activeNumber: 3,
    hasUnpublishedChanges: true,
    lastModifiedAt: new Date(2026, 0, 5, 14, 32).toISOString(),
    ...changes,
  }) as FormDraft;

const facts = (changes: Partial<StatusFacts> = {}): StatusFacts => ({
  owner: { formId: "1" } as StatusFacts["owner"],
  head: head(),
  isUnsaved: false,
  isNeverPublished: false,
  canPublish: true,
  ...changes,
});

const liveRead = vi.fn();
const form = (changes: object = {}) => ({
  id: "1",
  isEnabled: true,
  activeNumber: 3,
  publishedAt: "2025-03-12T10:00:00Z",
  publishedBy: null,
  ...changes,
});

const changes = (total: number) =>
  ({
    state: {
      step: "ready",
      isOther: false,
      changes: { publishedNumber: 3, isListed: true, total },
    },
    readAgain: vi.fn(),
  }) as never;

const trigger = () => screen.getByRole("button", { name: "Status details" });
const row = (label: string) =>
  screen.getByText(label, { selector: "dt" }).parentElement!.textContent;

/** The rows below Draft are loaded after the header. */
async function open() {
  fireEvent.click(trigger());
  await screen.findByText("Live", { selector: "dt" });
}

beforeEach(() => {
  liveRead.mockResolvedValue(form());
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      const body = await liveRead();
      return { ok: true, json: async () => body };
    }),
  );
  vi.mocked(useDraftChanges).mockReturnValue(changes(2));
  vi.mocked(useDraftCheck).mockReturnValue({
    check: { step: "checked", findings: [] },
    isChecking: false,
  });
});

describe("StatusPopover", () => {
  // A first import can outlast a wait on a loaded runner.
  beforeAll(async () => {
    await loadDetails();
  });

  it("shows the status with the unpublished changes, and reads nothing until it opens", () => {
    // Act
    render(<StatusPopover text="Saved" isSaved {...facts()} />);

    // Assert
    expect(screen.getByRole("status").textContent).toBe(
      "Saved · Unpublished changes",
    );
    expect(liveRead).not.toHaveBeenCalled();
  });

  it("leaves the unpublished changes to the mark on Publish, and still says them", () => {
    // Act
    render(<StatusPopover text="Saved" isSaved {...facts()} />);

    // Assert
    expect(
      screen
        .getByText("Unpublished changes", { exact: false })
        .closest(".sr-only"),
    ).not.toBeNull();
    expect(screen.getByText("Saved").closest(".sr-only")).toBeNull();
  });

  it.each([
    ["saved", { text: "Saved", isSaved: true }, "cloud"],
    ["being saved", { text: "Saving…" }, "spinner"],
    ["not saved", { text: "Offline", isProblem: true }, "cloud-off"],
  ])("shows an icon that says the draft is %s", (_name, status, icon) => {
    // Act
    render(<StatusPopover {...status} {...facts()} />);

    // Assert
    expect(
      document
        .querySelector("[data-status-icon]")
        ?.getAttribute("data-status-icon"),
    ).toBe(icon);
  });

  it("says nothing of publishing while the edits are not saved", () => {
    // Act
    render(<StatusPopover text="Saving…" {...facts()} />);

    // Assert
    expect(screen.getByRole("status").textContent).toBe("Saving…");
  });

  it("gives the draft, the live version, the changes and the checks", async () => {
    // Arrange
    render(<StatusPopover text="Saved" isSaved {...facts()} />);

    // Act
    await open();

    // Assert
    await waitFor(() => expect(row("Live")).toContain("v3 · Live since"));
    expect(row("Draft")).toMatch(/Saved.*(14|02):32/);
    expect(row("Changes")).toContain("2 not published");
    expect(row("Checks")).toContain("No problems");
    expect(
      screen.getByRole("dialog").querySelectorAll("button, a"),
    ).toHaveLength(0);
  });

  it.each([
    ["checks again a draft whose check gave no answer", "unknown", 1],
    ["keeps an answer it has", "checked", 0],
  ] as const)("on reopening, %s", async (_, step, times) => {
    // Arrange
    const checkAgain = vi.fn();
    vi.mocked(useDraftCheck).mockReturnValue({
      check: step === "unknown" ? { step } : { step, findings: [] },
      isChecking: false,
      checkAgain,
    });
    render(<StatusPopover text="Saved" isSaved {...facts()} />);
    await open();
    // The hook gives `checkAgain` only after a check ended; this mock has it at once.
    checkAgain.mockClear();

    // Act
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await open();

    // Assert
    expect(checkAgain).toHaveBeenCalledTimes(times);
  });

  it.each([["Offline. Not saved yet"], ["Changed elsewhere. Editing paused"]])(
    "repeats why the draft is not saved: %s",
    async (text) => {
      // Arrange
      render(<StatusPopover text={text} {...facts()} />);

      // Act
      await open();

      // Assert
      expect(row("Draft")).toContain(text);
    },
  );

  it("says a form was never published, with no changes to count", async () => {
    // Arrange
    liveRead.mockResolvedValue(form({ publishedAt: null, activeNumber: null }));
    render(
      <StatusPopover
        text="Saved"
        isSaved
        {...facts({ isNeverPublished: true })}
      />,
    );

    // Act
    await open();

    // Assert
    await waitFor(() => expect(row("Live")).toContain("Not published yet"));
    expect(screen.queryByText("Changes", { selector: "dt" })).toBeNull();
  });

  it("says a closed form takes no responses", async () => {
    // Arrange
    liveRead.mockResolvedValue(form({ isEnabled: false }));
    render(<StatusPopover text="Saved" isSaved {...facts()} />);

    // Act
    await open();

    // Assert
    await waitFor(() => expect(row("Live")).toContain("Closed"));
  });

  it("does not guess the live version or the changes when the reads fail", async () => {
    // Arrange
    liveRead.mockRejectedValue(new Error("offline"));
    vi.mocked(useDraftChanges).mockReturnValue({
      state: { step: "failed", message: "no" },
      readAgain: vi.fn(),
    });
    render(<StatusPopover text="Saved" isSaved {...facts()} />);

    // Act
    await open();

    // Assert
    await waitFor(() => expect(row("Live")).toContain("Could not read"));
    expect(row("Changes")).toContain("Could not read");
  });

  it("says None without reading when the draft matches the live version", async () => {
    // Arrange
    render(
      <StatusPopover
        text="Saved"
        isSaved
        {...facts({ head: head({ hasUnpublishedChanges: false }) })}
      />,
    );

    // Act
    await open();

    // Assert
    expect(row("Changes")).toContain("None");
    expect(useDraftChanges).not.toHaveBeenCalled();
  });

  it.each([
    ["an author who may not publish", { canPublish: false }],
    ["edits that are not saved", { isUnsaved: true }],
  ])("says Not checked, and runs no check, for %s", async (_who, changed) => {
    // Arrange
    vi.mocked(useDraftCheck).mockReturnValue({
      check: { step: "unknown" },
      isChecking: false,
    });
    render(<StatusPopover text="Saved" isSaved {...facts(changed)} />);

    // Act
    await open();

    // Assert
    expect(row("Checks")).toContain("Not checked");
    expect(
      vi.mocked(useDraftCheck).mock.calls.every(([, , isOff]) => isOff),
    ).toBe(true);
  });

  it("counts the findings to review", async () => {
    // Arrange
    vi.mocked(useDraftCheck).mockReturnValue({
      check: { step: "checked", findings: [{}, {}] as never },
      isChecking: false,
    });
    render(<StatusPopover text="Saved" isSaved {...facts()} />);

    // Act
    await open();

    // Assert
    expect(row("Checks")).toContain("2 to review");
  });

  it("keeps one check of a draft across openings, and starts none while closed", async () => {
    // Arrange
    const { rerender } = render(
      <StatusPopover text="Saved" isSaved {...facts()} />,
    );
    await open();

    // Act
    fireEvent.keyDown(trigger(), { key: "Escape" });
    rerender(
      <StatusPopover
        text="Saved"
        isSaved
        {...facts({ head: head({ version: "4" }) })}
      />,
    );

    // Assert
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(vi.mocked(useDraftCheck).mock.lastCall?.[2]).toBe(true);
  });

  it("checks nothing while closed after an edit is undone, and checks again on reopening", async () => {
    // Arrange
    const { rerender } = render(
      <StatusPopover text="Saved" isSaved {...facts()} />,
    );
    await open();
    fireEvent.keyDown(trigger(), { key: "Escape" });
    const isOff = () => vi.mocked(useDraftCheck).mock.lastCall?.[2];

    // Act
    rerender(<StatusPopover text="Saving…" {...facts({ isUnsaved: true })} />);
    rerender(<StatusPopover text="Saved" isSaved {...facts()} />);

    // Assert
    expect(isOff()).toBe(true);
    await open();
    expect(isOff()).toBe(false);
  });

  it("opens from the keyboard without taking focus, and closes on Escape", async () => {
    // Arrange
    render(<StatusPopover text="Saved" isSaved {...facts()} />);

    // Act
    act(() => trigger().focus());
    await screen.findByText("Live", { selector: "dt" });
    const focused = document.activeElement;
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });

    // Assert
    expect(focused).toBe(trigger());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("stays open when the focused trigger is clicked", async () => {
    // Arrange
    render(<StatusPopover text="Saved" isSaved {...facts()} />);
    act(() => trigger().focus());

    // Act
    fireEvent.pointerDown(trigger());
    await open();

    // Assert
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("shows a viewer the live version and no save status", async () => {
    // Arrange
    render(<StatusPopover {...facts()} />);
    expect(screen.getByRole("status").textContent).toBe("Unpublished changes");

    // Act
    await open();

    // Assert
    expect(screen.queryByText("Draft", { selector: "dt" })).toBeNull();
    expect(screen.queryByText("Checks", { selector: "dt" })).toBeNull();
  });

  it("does not call a never published form live for a viewer", () => {
    // Act
    render(<StatusPopover {...facts({ isNeverPublished: true })} />);

    // Assert
    expect(screen.getByRole("status").textContent).toBe("Not published yet");
  });

  it("does not count changes while an edit is not saved", async () => {
    // Arrange
    render(
      <StatusPopover
        text="Saving…"
        {...facts({
          head: head({ hasUnpublishedChanges: false }),
          isUnsaved: true,
        })}
      />,
    );

    // Act
    await open();

    // Assert
    expect(row("Changes")).toBe("ChangesNot counted until saved");
  });

  it("does not give another draft's count as this one's", async () => {
    // Arrange
    vi.mocked(useDraftChanges).mockReturnValue({
      state: { step: "ready", isOther: true, changes: { total: 4 } },
      readAgain: vi.fn(),
    } as never);
    render(<StatusPopover text="Saved" isSaved {...facts()} />);

    // Act
    await open();

    // Assert
    expect(row("Changes")).toBe("ChangesChanged elsewhere");
  });

  it("waits for a pointer to stay before it opens", async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<StatusPopover text="Saved" isSaved {...facts()} />);
    const area = trigger().parentElement!;

    // Act: a pointer that only crosses the status
    fireEvent.pointerEnter(area, { pointerType: "mouse" });
    fireEvent.pointerLeave(area, { pointerType: "mouse" });
    await act(() => vi.advanceTimersByTimeAsync(1000));

    // Assert
    expect(trigger().getAttribute("aria-expanded")).toBe("false");

    // Act
    fireEvent.pointerEnter(area, { pointerType: "mouse" });
    await act(() => vi.advanceTimersByTimeAsync(1000));

    // Assert
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    vi.useRealTimers();
  });

  it("checks nothing for a viewer", async () => {
    // Arrange
    render(<StatusPopover {...facts()} />);

    // Act
    await open();

    // Assert
    expect(
      vi.mocked(useDraftCheck).mock.calls.every(([, , isOff]) => isOff),
    ).toBe(true);
  });
});
