import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useEffect, useRef, useState } from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { Result } from "@/lib/result";
import {
  DraftAutosave,
  type DiscardResult,
  type DraftView,
  type DraftWrite,
  type WriteResult,
} from "@/lib/survey-features/draft-autosave/controller";
import { HUB_UPDATED } from "@/lib/utils/hub-updated";
import { discardDraftAction } from "../../discard-draft.action";
import { BUSY, PUBLISHING_UNSEEN } from "../../discard-refused";
import { discardBlockedBy } from "../../discard-blocked-by";
import { useDiscardDraft } from "../../use-discard-draft";
import { DiscardDialog } from "../discard-dialog";
import { DraftMenu } from "../draft-menu";

vi.mock("@/components/ui/toast", () => ({ toast: { success: vi.fn() } }));
vi.mock("../../discard-draft.action", () => ({ discardDraftAction: vi.fn() }));

const owner = { formId: "42", scope: "mine" };
const liveTargetToken = "c".repeat(64);
/** As after a save: its answer does not name the live version. */
const own: FormDraft = {
  version: "8",
  contentHash: "mine",
  jsonData: '{"title":"Mine"}',
  recordsSinceSnapshot: 0,
  activeNumber: 9,
  hasUnpublishedChanges: true,
};
const saved: FormDraft = { ...own, activeNumber: 4, liveTargetToken };
const theirs: FormDraft = {
  ...saved,
  version: "9",
  contentHash: "theirs",
  jsonData: '{"title":"Theirs"}',
};
const reset: FormDraft = {
  ...saved,
  version: "10",
  contentHash: "live",
  jsonData: '{"title":"Live"}',
  hasUnpublishedChanges: false,
};

const discard = vi.mocked(discardDraftAction);
const readDraft = vi.fn<() => Promise<Result<FormDraft>>>();
const load = vi.fn();
const send = vi.fn<(request: DraftWrite) => Promise<WriteResult>>();
/** Renders the designer again, as the autosave does. */
let showChange: (view: DraftView) => void = () => {};
const findRunning = vi.fn<() => Promise<unknown>>();
const isShown = { current: false };
let controller: DraftAutosave;

function Designer() {
  const trigger = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState<DraftView>();
  useEffect(() => {
    showChange = setView;
    return () => {
      showChange = () => {};
    };
  }, []);
  const discarding = useDiscardDraft({
    owner,
    controller,
    latest: {
      get current() {
        return controller.savedHead;
      },
    },
    isShown,
    isPaused: view?.status === "conflict",
    readDraft,
    onHubUpdated: () => {},
  });
  const blockedBy = () =>
    discardBlockedBy({
      head: controller.savedHead,
      isNeverPublished: false,
      isOnline: navigator.onLine,
      isUnsaved: controller.hasLocalWork,
      isPublishing: false,
    });
  return (
    <>
      <DraftMenu
        trigger={trigger}
        blockedBy={blockedBy}
        onDiscard={() => void discarding.open()}
      />
      <DiscardDialog discarding={discarding} trigger={trigger} />
    </>
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) =>
  act(async () => {
    fireEvent.click(button(name));
  });
const openMenu = () =>
  act(async () => {
    fireEvent.keyDown(button("Draft actions"), { key: "Enter" });
  });
async function ask() {
  render(<Designer />);
  await openMenu();
  await act(async () => {
    fireEvent.click(screen.getByRole("menuitem"));
  });
}

beforeEach(() => {
  controller = new DraftAutosave(DraftAutosave.empty(own), {
    sessionId: "tab",
    persist: () => Promise.resolve(),
    send,
    load,
    online: () => true,
    change: (view) => showChange(view),
  });
  controller.open(own);
  readDraft.mockResolvedValue(Result.success(saved));
  findRunning.mockResolvedValue(null);
  vi.stubGlobal("fetch", async () => Response.json(await findRunning()));
});

describe("discarding the unpublished changes", () => {
  it("names the live version, and goes back to it on a yes", async () => {
    // Arrange
    discard.mockResolvedValue({ kind: "saved", head: reset });
    await ask();
    expect(screen.getByText(/goes back to v4, the live version/)).toBeTruthy();
    expect(screen.getByText(/JSON text you kept for this form is deleted too/)).toBeTruthy();

    // Act
    await press("Discard changes");

    // Assert
    expect(discard).toHaveBeenCalledWith(owner, {
      version: "8",
      baselineToken: undefined,
      liveTarget: { publishedNumber: 4, liveTargetToken },
    });
    expect(load).toHaveBeenLastCalledWith(reset.jsonData);
    expect(controller.savedHead).toEqual(reset);
    expect(toast.success).toHaveBeenCalledWith("The draft is back to v4.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("discards nothing on Cancel, and gives the focus back", async () => {
    // Arrange
    await ask();

    // Act
    await press("Cancel");

    // Assert
    expect(discard).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(document.activeElement).toBe(button("Draft actions")),
    );
  });

  it("discards nothing when it cannot find out in time whether the form is being published", async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
    await ask();
    findRunning.mockReturnValue(new Promise(() => {}));
    await press("Discard changes");
    expect(button("Cancel")).toHaveProperty("disabled", true);

    // Act
    await act(() => vi.advanceTimersByTimeAsync(11_000));

    // Assert
    screen.getByRole("alertdialog", { name: "The changes were not discarded" });
    screen.getByText(/Could not check whether this form is being published/);
    expect(discard).not.toHaveBeenCalled();
    findRunning.mockResolvedValue(null);
    await press("Try again");
    expect(screen.getByText(/goes back to v4/)).toBeTruthy();
  });

  it("goes ahead when the lookup fails, as the API refuses during a publish", async () => {
    // Arrange
    discard.mockResolvedValue({ kind: "saved", head: reset });
    await ask();
    findRunning.mockRejectedValue(new TypeError("Failed to fetch"));

    // Act
    await press("Discard changes");

    // Assert
    expect(discard).toHaveBeenCalledOnce();
  });

  it.each([
    ["the lookup", () => findRunning.mockReturnValue(new Promise(() => {}))],
    ["the draft", () => readDraft.mockReturnValue(new Promise(() => {}))],
  ])("does not read for ever when %s gets no answer", async (what, given) => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
    given();
    await ask();

    // Act
    await act(() => vi.advanceTimersByTimeAsync(61_000));

    // Assert
    const text =
      what === "the draft" ? /Could not read the draft/ : /goes back to v4/;
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("sends nothing once the author has left the designer", async () => {
    // Arrange
    const running = Promise.withResolvers<unknown>();
    await ask();
    findRunning.mockReturnValue(running.promise);
    await press("Discard changes");

    // Act
    cleanup();
    await act(async () => running.resolve(null));

    // Assert
    expect(discard).not.toHaveBeenCalled();
  });

  it("does not speak of a discard when a draft that moved cannot be shown", async () => {
    // Arrange
    readDraft.mockResolvedValue(Result.success(theirs));
    load.mockImplementation(() => {
      throw new Error("the Creator failed");
    });
    onTestFinished(() => void load.mockReset());
    await ask();

    // Act
    await press("Load the saved draft");

    // Assert
    screen.getByRole("alertdialog", { name: "The changes were not discarded" });
    expect(screen.getByText(/could not be shown here/)).toBeTruthy();
  });

  it("cannot be cancelled or sent twice while it runs", async () => {
    // Arrange
    const reply = Promise.withResolvers<DiscardResult>();
    discard.mockReturnValue(reply.promise);
    await ask();

    // Act
    await press("Discard changes");
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });

    // Assert
    expect(button("Cancel")).toHaveProperty("disabled", true);
    expect(button("Discarding…")).toHaveProperty("disabled", true);
    await act(async () => reply.resolve({ kind: "saved", head: reset }));
    expect(discard).toHaveBeenCalledOnce();
  });

  it("does not ask about a draft that someone else saved, and offers it", async () => {
    // Arrange: the action hands back an older read than the one a reload makes
    readDraft.mockResolvedValue(Result.success(theirs));
    await ask();
    expect(screen.queryByRole("button", { name: /^Discard/ })).toBeNull();

    // Act
    await press("Load the saved draft");

    // Assert
    expect(discard).not.toHaveBeenCalled();
    expect(load).toHaveBeenLastCalledWith(theirs.jsonData, "refresh");
    expect(controller.savedHead).toEqual(theirs);
  });

  it("keeps a draft that was saved between the question and the yes", async () => {
    // Arrange
    discard.mockResolvedValue({ kind: "stale", head: theirs });
    await ask();

    // Act
    await press("Discard changes");

    // Assert
    expect(screen.getByText(/nothing was discarded/)).toBeTruthy();
    expect(load).not.toHaveBeenCalledWith(theirs.jsonData);
    readDraft.mockResolvedValue(Result.success(theirs));
    await press("Load the saved draft");
    expect(controller.savedHead).toEqual(theirs);
  });

  it("asks again about another live version", async () => {
    // Arrange
    const published = {
      ...saved,
      activeNumber: 5,
      liveTargetToken: "d".repeat(64),
    };
    discard.mockResolvedValue({ kind: "stale", head: published });
    await ask();
    await press("Discard changes");
    readDraft.mockResolvedValue(Result.success(published));
    await press("Load the saved draft");

    // Act
    await openMenu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem"));
    });

    // Assert
    expect(screen.getByText(/goes back to v5/)).toBeTruthy();
  });

  it("does not say that nothing was discarded when the answer was lost", async () => {
    // Arrange
    discard.mockRejectedValue(new Error("network"));
    await ask();
    await press("Discard changes");
    expect(screen.getByText("We could not confirm the discard")).toBeTruthy();
    expect(screen.queryByText(/not discarded/)).toBeNull();

    // Act: the server had discarded it, only its answer was lost
    readDraft.mockResolvedValue(Result.success(reset));
    await press("Check the draft");

    // Assert
    expect(screen.getByText(/nothing left to discard/)).toBeTruthy();
    expect(screen.queryByText(/nothing was discarded/)).toBeNull();
    await press("Load the saved draft");
    expect(controller.savedHead).toEqual(reset);
  });

  describe("after its answer was lost", () => {
    const loseAnswer = async () => {
      discard.mockRejectedValue(new TypeError("Failed to fetch"));
      await ask();
      await press("Discard changes");
    };
    const saysNothingWasDiscarded = () =>
      screen.queryByText(/not discarded|nothing was discarded/);

    it.each([
      [
        "the draft cannot be read",
        () => readDraft.mockRejectedValue(new Error("offline")),
      ],
      [
        "a publication runs",
        () => findRunning.mockResolvedValue({ id: "7", status: "committing" }),
      ],
      [
        "someone saved since",
        () => readDraft.mockResolvedValue(Result.success(theirs)),
      ],
    ])("does not say that nothing was discarded when %s", async (_, change) => {
      // Arrange
      await loseAnswer();
      change();

      // Act
      await press("Check the draft");

      // Assert
      expect(screen.getByText(/may or may not/)).toBeTruthy();
      expect(saysNothingWasDiscarded()).toBeNull();
    });

    it("still does not know when the draft it found cannot be loaded, also after it was closed", async () => {
      // Arrange
      await loseAnswer();
      readDraft.mockResolvedValue(Result.success(reset));
      await press("Check the draft");
      readDraft.mockRejectedValue(new Error("offline"));

      // Act
      await press("Load the saved draft");

      // Assert
      expect(screen.getByText(/may or may not/)).toBeTruthy();
      await press("Close");
      await openMenu();
      await act(async () => {
        fireEvent.click(screen.getByRole("menuitem"));
      });
      expect(screen.getByText(/may or may not/)).toBeTruthy();
      expect(saysNothingWasDiscarded()).toBeNull();
    });

    it("waits no longer for it than for a save", async () => {
      // Arrange
      vi.useFakeTimers({ shouldAdvanceTime: true });
      onTestFinished(() => void vi.useRealTimers());
      discard.mockReturnValue(new Promise(() => {}));
      await ask();
      await press("Discard changes");
      expect(button("Cancel")).toHaveProperty("disabled", true);

      // Act
      await act(() => vi.advanceTimersByTimeAsync(61_000));

      // Assert
      expect(screen.getByText(/may or may not/)).toBeTruthy();
      expect(button("Close")).toHaveProperty("disabled", false);
    });

    it("says so when the canvas still cannot show the live form", async () => {
      // Arrange
      discard.mockResolvedValue({ kind: "saved", head: reset });
      load.mockImplementation(() => {
        throw new Error("the Creator failed");
      });
      onTestFinished(() => void load.mockReset());
      await ask();
      await press("Discard changes");
      readDraft.mockResolvedValue(Result.success(reset));
      await press("Check the draft");

      // Act
      await press("Load the saved draft");

      // Assert
      expect(screen.getByText(/could not be shown/)).toBeTruthy();
      expect(controller.savedHead.version).toBe(own.version);
    });

    it("closes for the conflict dialog when a held edit is refused later", async () => {
      // Arrange
      const answer = Promise.withResolvers<DiscardResult>();
      discard.mockReturnValue(answer.promise);
      await ask();
      await press("Discard changes");
      controller.edit('{"title":"Newer"}');
      send.mockResolvedValue({ kind: "stale", head: reset });

      // Act
      await act(async () => answer.reject(new TypeError("Failed to fetch")));
      await act(() => controller.flush());

      // Assert
      expect(controller.editingPaused).toBe(true);
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    describe("and the draft turns out to be unchanged", () => {
      const DOUBT =
        /earlier discard was not confirmed and may still go through/;
      const askAgain = async () => {
        await loseAnswer();
        await press("Check the draft");
      };
      const openAgain = async () => {
        await openMenu();
        await act(async () => {
          fireEvent.click(screen.getByRole("menuitem"));
        });
      };

      it("asks again, and says that the first discard may still go through", async () => {
        // Act
        await askAgain();

        // Assert
        expect(button("Discard changes")).toBeTruthy();
        expect(screen.getByText(DOUBT)).toBeTruthy();
      });

      it("still says so after Cancel, when it is opened again", async () => {
        // Arrange
        await askAgain();
        await press("Cancel");

        // Act
        await openAgain();

        // Assert
        expect(button("Discard changes")).toBeTruthy();
        expect(screen.getByText(DOUBT)).toBeTruthy();
      });

      it.each([
        ["the draft is busy", BUSY],
        ["the form is being published", PUBLISHING_UNSEEN],
      ])(
        "does not say that nothing was discarded when %s on the second yes",
        async (_, message) => {
          // Arrange
          await askAgain();
          discard.mockResolvedValue({ kind: "error", message });

          // Act
          await press("Discard changes");

          // Assert
          expect(screen.getByText(/may or may not/)).toBeTruthy();
          expect(saysNothingWasDiscarded()).toBeNull();
        },
      );

      it("has no doubt left once a second discard was confirmed", async () => {
        // Arrange
        await askAgain();
        discard.mockResolvedValue({ kind: "saved", head: reset });
        await press("Discard changes");
        const next = { ...saved, version: "11" };
        await act(() => controller.refreshPublishedHead(next));
        readDraft.mockResolvedValueOnce(Result.success(next));

        // Act
        await openAgain();

        // Assert
        expect(button("Discard changes")).toBeTruthy();
        expect(screen.queryByText(DOUBT)).toBeNull();
        await press("Cancel");
        readDraft.mockRejectedValue(new Error("offline"));
        await openAgain();
        expect(saysNothingWasDiscarded()).toBeTruthy();
      });

      it("has no doubt left once a newer version was saved, which the API protects from the first discard", async () => {
        // Arrange
        await askAgain();
        await press("Cancel");
        const next = { ...saved, version: "10", contentHash: "next" };
        send.mockResolvedValue({ kind: "saved", head: next });
        controller.edit('{"title":"Next"}');
        await act(() => controller.flush());
        readDraft.mockResolvedValue(Result.success(next));

        // Act
        await openAgain();

        // Assert
        expect(button("Discard changes")).toBeTruthy();
        expect(screen.queryByText(DOUBT)).toBeNull();
      });
    });
  });

  it("does not discard an edit that is not saved yet", async () => {
    // Arrange
    await ask();
    controller.edit('{"title":"Newer"}');

    // Act
    await press("Discard changes");

    // Assert
    expect(discard).not.toHaveBeenCalled();
    expect(controller.localDocument).toContain("Newer");
    expect(screen.getByText(/not saved yet/)).toBeTruthy();
  });

  it("says that the draft could not be read", async () => {
    // Arrange
    readDraft.mockRejectedValue(new Error("network"));

    // Act
    await ask();

    // Assert
    expect(screen.getByText(/Could not read the draft/)).toBeTruthy();
  });

  it("asks about the draft on screen at the click, not one that arrives during the read", async () => {
    // Arrange
    const read = Promise.withResolvers<Result<FormDraft>>();
    readDraft.mockReturnValue(read.promise);
    await ask();

    // Act
    await act(async () => {
      await controller.refreshPublishedHead(theirs);
      read.resolve(Result.success(theirs));
    });

    // Assert
    expect(screen.getByText(/nothing was discarded/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Discard/ })).toBeNull();
  });

  it("loads nothing once the author closed it during the read", async () => {
    // Arrange
    readDraft.mockResolvedValue(Result.success(theirs));
    await ask();
    const read = Promise.withResolvers<Result<FormDraft>>();
    readDraft.mockReturnValue(read.promise);
    await press("Load the saved draft");
    expect(button("Loading…")).toHaveProperty("disabled", true);
    await press("Close");

    // Act
    await act(async () => read.resolve(Result.success(theirs)));

    // Assert
    expect(controller.savedHead).toEqual(own);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("is known to be open until it is closed", async () => {
    // Arrange
    await ask();
    expect(isShown.current).toBe(true);

    // Act
    await press("Cancel");

    // Assert
    expect(isShown.current).toBe(false);
  });

  it("does not ask while a publication runs, whoever started it", async () => {
    // Arrange
    findRunning.mockResolvedValue({ id: "77", status: "running" });

    // Act
    await ask();

    // Assert
    expect(screen.getByText(/is being published/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Discard/ })).toBeNull();
  });

  it("discards nothing when a publication started after the question", async () => {
    // Arrange
    await ask();
    findRunning.mockResolvedValue({ id: "77", status: "running" });

    // Act
    await press("Discard changes");

    // Assert
    expect(discard).not.toHaveBeenCalled();
    expect(screen.getByText(/is being published/)).toBeTruthy();
  });

  it("shows the server's reason when it refuses, and asks again on Try again", async () => {
    // Arrange
    const message = "This form is being published. Try again later.";
    discard.mockResolvedValue({ kind: "error", message });
    await ask();
    await press("Discard changes");
    expect(screen.getByText("The changes were not discarded")).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();

    // Act
    await press("Try again");

    // Assert
    expect(button("Discard changes")).toBeTruthy();
    expect(controller.savedHead).toEqual(own);
  });

  it("says that the browser went offline after the question", async () => {
    // Arrange
    await ask();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);

    // Act
    await press("Discard changes");

    // Assert
    expect(discard).not.toHaveBeenCalled();
    expect(screen.getByText(/You are offline/)).toBeTruthy();
  });

  it("leaves an edit made while it ran to the conflict dialog", async () => {
    // Arrange
    const reply = Promise.withResolvers<DiscardResult>();
    discard.mockReturnValue(reply.promise);
    await ask();
    await press("Discard changes");

    // Act
    controller.edit('{"title":"Newer"}');
    await act(async () => reply.resolve({ kind: "saved", head: reset }));

    // Assert
    expect(controller.editingPaused).toBe(true);
    expect(controller.localDocument).toContain("Newer");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("offers no retry to a page older than the Hub", async () => {
    // Arrange
    discard.mockResolvedValue({ kind: "outdated", message: HUB_UPDATED });
    await ask();

    // Act
    await press("Discard changes");

    // Assert
    expect(screen.getByText(HUB_UPDATED)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(button("Close")).toBeTruthy();
  });

  it("can be closed when the restored draft cannot be shown", async () => {
    // Arrange
    discard.mockResolvedValue({ kind: "saved", head: reset });
    await ask();
    load.mockImplementationOnce(() => {
      throw new Error("the Creator failed");
    });

    // Act
    await press("Discard changes");

    // Assert
    expect(screen.getByText("We could not confirm the discard")).toBeTruthy();
    expect(button("Close")).toHaveProperty("disabled", false);
  });

  it("moves the focus to the title when the result replaces the question", async () => {
    // Arrange
    discard.mockResolvedValue({ kind: "stale", head: theirs });
    await ask();

    // Act
    await press("Discard changes");

    // Assert
    expect(document.activeElement?.textContent).toContain("has changed");
  });
});

describe("the menu item", () => {
  const state = {
    head: own,
    isNeverPublished: false,
    isOnline: true,
    isUnsaved: false,
    isPublishing: false,
  };

  it.each([
    ["has not been published", { head: { ...own, activeNumber: null } }],
    ["has not been published", { isNeverPublished: true }],
    ["You are offline", { isOnline: false }],
    ["changes are not saved", { isUnsaved: true }],
    ["publishing has ended", { isPublishing: true }],
    ["already matches", { head: reset }],
  ])("says why it is off: %s", (reason, change) => {
    // Act & Assert
    const text = discardBlockedBy({ ...state, ...change });
    expect(text).toContain(reason);
  });

  it("opens nothing while it is off", async () => {
    // Arrange
    controller.edit('{"title":"Newer"}');

    // Act
    await ask();

    // Assert
    expect(
      screen.getByText("Your latest changes are not saved yet."),
    ).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
