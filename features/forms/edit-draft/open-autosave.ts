import { SecureConnectionRequiredError } from "@endatix/survey-journal/hash";
import type {
  DraftAcknowledgement,
  FormDraft,
} from "@/lib/endatix-api/forms/draft-types";
import {
  DraftAutosave,
  type DraftView,
  type DraftWrite,
  type WriteResult,
} from "@/lib/survey-features/draft-autosave/controller";
import { unreachable } from "@/lib/survey-features/draft-autosave/draft-queue";
import type { SetAsideCopy } from "@/lib/survey-features/draft-autosave/draft-copies";
import { preloadReplay } from "@/lib/survey-features/draft-autosave/journal-batch";
import { inTime } from "@/lib/utils/in-time";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import type { DesignerOwner } from "./designer-access.server";
import { persistTo, type DeviceCopy } from "./device-copy";
import { addLeavingSave } from "../leaving-saves";
import { rememberDraft } from "./newest-draft";
import { saveDraftAction, type DraftSaveReply } from "./save-draft.action";
import { textKeeper, type TextKeeper } from "./text-keeper";
import { SENT_WITHIN_MS } from "./time-limits";

const FIRST_RETRY_MS = 5_000;
const LAST_RETRY_MS = 60_000;
/** A survey that crashes the browser does so as its canvas is drawn. */
const SURVIVED_AFTER_MS = 1_000;

/** Autosaves whose page closed before everything was saved, by scope. Only this tab has their edits. */
const unsaved = new Map<string, LeftAutosave>();

/** What the draft's previous designer in this tab has not saved yet; `undefined` when all of it is saved. */
export function earlierSave(scope: string) {
  return unsaved.get(scope);
}

/** Each test starts in a tab of its own. */
export function forgetUnsavedForTests() {
  for (const { end } of unsaved.values()) end();
}

type Bindings = {
  change(view: DraftView): void;
  /** Shows a draft that the autosave took over from the server. */
  load(jsonData: string): void;
};

/** Edits that came back from the device by themselves, and what their Undo needs. */
export type RestoredEdits = {
  editedAt: number;
  /** The draft before them. */
  before: string;
  /** The controller's revision with them; any later one holds newer work. */
  revision: number;
};

export type OpenAutosave = {
  controller: DraftAutosave;
  /** Until the author has seen the notice, or it no longer fits. */
  restored?: RestoredEdits;
  /** Copies on this device that only the author can bring back. */
  setAside: SetAsideCopy[];
  /** The JSON tab's text that could not be saved; only with a copy on the device. */
  keptText?: TextKeeper;
  /** A canvas shows the draft. */
  onShown(): void;
  /** The canvas is about to show the draft: from here on, a failing page is blamed on it. */
  onShowing(): void;
  /** Sends what is left, then ends; true when some of it is not saved, and stays in this tab. */
  stop(): Promise<boolean>;
};

type LeftAutosave = OpenAutosave & {
  /** Settles once the last edit was saved, or the first try to save it failed. */
  stopped: Promise<boolean>;
  /** Goes on with the unsaved edits in another designer. */
  reopen(bindings: Bindings): OpenAutosave;
  end(): void;
};

/** The head after an autosave: the survey that was sent, under the version the server gave it. */
function acknowledgedHead(
  base: FormDraft,
  { jsonData }: DraftWrite,
  { version, contentHash, recordsSinceSnapshot }: DraftAcknowledgement,
): FormDraft {
  return {
    ...base,
    version,
    contentHash,
    recordsSinceSnapshot,
    jsonData,
    baselineToken: undefined,
    // The reply does not say when; the time of an earlier save would pass for it.
    lastModifiedAt: undefined,
    hasUnpublishedChanges: true,
  };
}

/** The one failure that no retry can mend; any other is a lost connection to the caller. */
function outdated(error: unknown): WriteResult {
  if (isHubUpdated(error)) return { kind: "outdated", message: HUB_UPDATED };
  throw error;
}

/** Answers a request sent again also with the late success of an earlier try; its late failure does not count. */
function savedByAnyTry() {
  let last: { request: DraftWrite; saved: Promise<DraftSaveReply> } | undefined;
  return (request: DraftWrite, answer: Promise<DraftSaveReply>) => {
    const earlier = last?.request === request ? [last.saved] : [];
    const saved = new Promise<DraftSaveReply>((resolve) => {
      const keep = (reply: DraftSaveReply) => {
        if (["saved", "acknowledged"].includes(reply.kind)) resolve(reply);
      };
      for (const one of [answer, ...earlier]) one.then(keep, () => {});
    });
    last = { request, saved };
    return Promise.race([answer, ...earlier]);
  };
}

/** Tries again, less and less often, while the browser is online but the server is not answering. */
function retryLater(resume: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wait = FIRST_RETRY_MS;
  const cancel = () => clearTimeout(timer);
  return {
    cancel,
    onChange({ status }: DraftView) {
      if (status === "saved") wait = FIRST_RETRY_MS;
      cancel();
      if (status !== "offline" || !navigator.onLine) return;
      timer = setTimeout(resume, wait);
      wait = Math.min(wait * 2, LAST_RETRY_MS);
    },
  };
}

/** A save whose content is only read when it is sent. */
function readWhenSent(read: () => DraftWrite): DraftWrite {
  return {
    get version() {
      return read().version;
    },
    get baselineToken() {
      return read().baselineToken;
    },
    get jsonData() {
      return read().jsonData;
    },
    get batch() {
      return read().batch;
    },
  };
}

/** Sends saves, and knows whether one of them has no answer yet. */
function actionCalls(owner: DesignerOwner) {
  let unanswered = 0;
  return {
    hasUnanswered: () => unanswered > 0,
    async send(request: DraftWrite) {
      unanswered++;
      try {
        return await saveDraftAction(owner, request);
      } finally {
        unanswered--;
      }
    },
  };
}

/**
 * Lets one save at most wait behind one that has no answer. Next sends a page's server actions one
 * after another, and reads their arguments when their turn comes: a later save joins the waiting one,
 * which then sends the newest.
 */
function oneWaiting(owner: DesignerOwner) {
  type Waiting = { request: DraftWrite; answer: Promise<DraftSaveReply> };
  const calls = actionCalls(owner);
  let waiting: Waiting | undefined;
  return (request: DraftWrite) => {
    if (waiting) {
      waiting.request = request;
      return waiting.answer;
    }
    if (!calls.hasUnanswered()) return calls.send(request);
    const next = { request } as Waiting;
    const leave = () => {
      if (waiting === next) waiting = undefined;
    };
    waiting = next;
    const content = readWhenSent(() => {
      leave();
      return next.request;
    });
    next.answer = calls.send(content).finally(leave);
    return next.answer;
  };
}

/** Sends one save, and answers it within the limit. A slower one is sent again, and whichever try is saved first counts. */
function sender(owner: DesignerOwner, savedHead: () => FormDraft) {
  const tries = savedByAnyTry();
  const send = oneWaiting(owner);
  return async (request: DraftWrite): Promise<WriteResult> => {
    const answer = send(request).catch(outdated);
    const reply = await inTime(
      tries(request, answer),
      SENT_WITHIN_MS,
      unreachable(),
    );
    if (reply.kind !== "acknowledged") return reply;
    return {
      kind: "saved",
      head: acknowledgedHead(savedHead(), request, reply.acknowledgement),
    };
  };
}

/**
 * What reading a page again waits for. A refresh that fails loads the whole Hub again, which asks to
 * leave while edits are unsaved: after a save that got no answer, pages wait for one that does.
 * They wait likewise when the Hub was updated, until the edits are no longer kept.
 */
function holdWhileUnanswered() {
  let isHeld = false;
  let release = () => {};
  return {
    onChange({ status }: DraftView) {
      // After the Hub was updated, any read loads it again.
      isHeld = ["offline", "saving", "outdated"].includes(status);
      if (!isHeld) release();
    },
    /** Another designer has the edits now, or nothing has. */
    release: () => release(),
    async after(stopped: Promise<boolean>) {
      if (!(await stopped) || !isHeld) return;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    },
  };
}

/** Resumes when the author is back, and asks before the tab closes while `isKept` says it has the only copy. */
function listen(resume: () => void, isKept: () => boolean) {
  const listening = new AbortController();
  const { signal } = listening;
  // Back online, or back in this tab after signing in from another one.
  for (const event of ["online", "offline", "focus"])
    window.addEventListener(event, resume, { signal });
  const ask = (event: BeforeUnloadEvent) => {
    if (!isKept()) return;
    event.preventDefault();
    event.returnValue = ""; // Required for older browsers
  };
  window.addEventListener("beforeunload", ask, { signal });
  return listening;
}

/**
 * Holds saves back until the canvas has survived what came from the device: a survey that crashes the
 * designer must not reach the draft, where it would crash everyone's.
 */
function untilSurvived({ tab, left }: Partial<DeviceCopy>) {
  let isPending = !!left;
  let wasShowing = false;
  let settle: (hasSurvived: boolean) => void = () => {};
  const survived = new Promise<boolean>((resolve) => {
    settle = resolve;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const finish = (hasSurvived: boolean) => {
    isPending = false;
    clearTimeout(timer);
    settle(hasSurvived);
  };
  const survive = () => {
    tab?.survived();
    finish(true);
  };
  if (!left) finish(true);
  return {
    isPending: () => isPending,
    wasShowing: () => wasShowing,
    onShowing() {
      wasShowing = true;
    },
    survive,
    /** Nothing that waits is sent any more. */
    giveUp: () => finish(false),
    onShown() {
      if (isPending) timer ??= setTimeout(survive, SURVIVED_AFTER_MS);
    },
    async whenSurvived() {
      if (!(await survived)) throw new Error("The canvas closed too early.");
    },
  };
}

/** Starts with what the device kept: as the author's next edit, or as one side of the choice between two drafts. */
function start(
  controller: DraftAutosave,
  head: FormDraft,
  left: DeviceCopy["left"],
): RestoredEdits | undefined {
  if (!left?.isMoved) controller.open(head);
  if (!left) return undefined;
  controller.edit(left.survey, [], left.editedAt);
  if (left.isMoved) {
    controller.publicationConflict(head);
    return undefined;
  }
  const { editedAt } = left;
  return { editedAt, before: head.jsonData, revision: controller.revision };
}

/**
 * Saves the designer's edits to the draft until it is stopped and everything is saved. What is not
 * saved stays in this tab, for the next designer, and on the device when it has a `copy` there.
 */
export function openAutosave(
  owner: DesignerOwner,
  head: FormDraft,
  bindings: Bindings,
  device: Partial<DeviceCopy> = {},
): OpenAutosave {
  // A journal save hashes the survey, which a browser only does on a secure page.
  if (!globalThis.crypto?.subtle) throw new SecureConnectionRequiredError();
  const { scope } = owner;
  /** The designer on screen; none after it closed. */
  let shown: Bindings | undefined = bindings;
  const resume = () => void controller.resume();
  const retry = retryLater(resume);
  const holding = holdWhileUnanswered();
  const { tab, left } = device;
  // The version the edits were made on, so that nothing but the author's choice can save them over a newer one.
  const base = left?.isMoved ? { ...head, ...left.base } : head;
  const guard = untilSurvived(device);
  const openedOn = window.location.pathname;
  const send = sender(owner, () => controller.savedHead);
  const controller: DraftAutosave = new DraftAutosave(
    DraftAutosave.empty(base),
    {
      sessionId: crypto.randomUUID(),
      persist: persistTo(tab, left),
      send: (request) => guard.whenSurvived().then(() => send(request)),
      load: (json) => shown?.load(json),
      online: () => navigator.onLine,
      change(view) {
        // Not the pair of an old version and the newer survey that a choice starts from.
        if (!left?.isMoved || controller.savedHead !== base)
          rememberDraft(scope, controller.savedHead);
        retry.onChange(view);
        holding.onChange(view);
        keptText?.queued(view.count);
        shown?.change(view);
        if (view.status === "saved") endUnseen();
      },
    },
  );
  const keptText = tab && textKeeper(tab, controller, head);
  // An open designer asks for itself.
  const listening = listen(resume, () => !shown && controller.hasUnsavedWork);
  const restored = start(controller, head, left);
  const startedWith = controller.revision;
  preloadReplay();
  const close = async (hasCrashed = false) => {
    listening.abort();
    retry.cancel();
    await controller.close().catch(() => {});
    await tab?.release({ hasCrashed });
  };
  const end = () => {
    unsaved.delete(scope);
    holding.release();
    void close().catch(() => {});
  };
  /** Ends an autosave that no designer shows, once it has nothing left to save. */
  function endUnseen() {
    if (!shown && !controller.hasUnsavedWork && !listening.signal.aborted)
      end();
  }
  const finish = async () => {
    // The canvas detaches in the same unmount and hands over its last edit first.
    await Promise.resolve();
    shown = undefined;
    if (guard.isPending()) {
      // Only a designer that fails closes on its own address: the error page takes its place.
      const hasCrashed =
        guard.wasShowing() && window.location.pathname === openedOn;
      if (hasCrashed || controller.revision === startedWith) {
        // The canvas did not prove the survey. It stays on the device, and not in this tab.
        const closed = close(hasCrashed);
        guard.giveUp();
        // The next designer waits for this, and then finds it there.
        await closed.catch(() => {});
        unsaved.delete(scope);
        return false;
      }
      guard.survive();
    }
    // Nothing is published any more once the page is gone.
    controller.release();
    await controller.flush();
    // Until its answer the draft is not the one the next designer should open.
    await controller.whenDiscarded();
    endUnseen();
    return unsaved.get(scope) === autosave;
  };
  const autosave: LeftAutosave = {
    controller,
    restored,
    keptText,
    setAside: tab?.setAside ?? [],
    onShowing: guard.onShowing,
    onShown: guard.onShown,
    stopped: Promise.resolve(false),
    stop() {
      unsaved.set(scope, autosave);
      autosave.stopped = finish();
      addLeavingSave(holding.after(autosave.stopped));
      return autosave.stopped;
    },
    reopen(next) {
      shown = next;
      unsaved.delete(scope);
      holding.release();
      controller.reshow();
      keptText?.setAside();
      // The author may have signed in again in this very tab.
      if (controller.needsSignIn) resume();
      return autosave;
    },
    end,
  };
  return autosave;
}
