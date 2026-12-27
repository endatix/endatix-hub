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
import { preloadReplay } from "@/lib/survey-features/draft-autosave/journal-batch";
import { inTime } from "@/lib/utils/in-time";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import type { DesignerOwner } from "./designer-access.server";
import { rememberDraft } from "./newest-draft";
import { saveDraftAction, type DraftSaveReply } from "./save-draft.action";

const FIRST_RETRY_MS = 5_000;
const LAST_RETRY_MS = 60_000;

/** The largest save, 20 MB, takes 53 s to send at 3 Mbit/s. A slower one is sent again, and whichever try is saved first counts. */
const SAVED_WITHIN_MS = 60_000;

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

export type OpenAutosave = {
  controller: DraftAutosave;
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

/** Sends one save, and answers it within the limit. */
function sender(owner: DesignerOwner, savedHead: () => FormDraft) {
  const tries = savedByAnyTry();
  const send = oneWaiting(owner);
  return async (request: DraftWrite): Promise<WriteResult> => {
    const answer = send(request).catch(outdated);
    const reply = await inTime(
      tries(request, answer),
      SAVED_WITHIN_MS,
      unreachable(),
    );
    if (reply.kind !== "acknowledged") return reply;
    return {
      kind: "saved",
      head: acknowledgedHead(savedHead(), request, reply.acknowledgement),
    };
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
 * Saves the designer's edits to the draft until it is stopped and everything is saved. What is not
 * saved stays in this tab, for the next designer. Nothing is kept on this device.
 */
export function openAutosave(
  owner: DesignerOwner,
  head: FormDraft,
  bindings: Bindings,
): OpenAutosave {
  // A journal save hashes the survey, which a browser only does on a secure page.
  if (!globalThis.crypto?.subtle) throw new SecureConnectionRequiredError();
  const { scope } = owner;
  /** The designer on screen; none after it closed. */
  let shown: Bindings | undefined = bindings;
  const resume = () => void controller.resume();
  const retry = retryLater(resume);
  const controller: DraftAutosave = new DraftAutosave(
    DraftAutosave.empty(head),
    {
      sessionId: crypto.randomUUID(),
      persist: () => Promise.resolve(),
      send: sender(owner, () => controller.savedHead),
      load: (json) => shown?.load(json),
      online: () => navigator.onLine,
      change(view) {
        rememberDraft(scope, controller.savedHead);
        retry.onChange(view);
        shown?.change(view);
        if (view.status === "saved") endUnseen();
      },
    },
  );
  // An open designer asks for itself.
  const listening = listen(resume, () => !shown && controller.hasLocalWork);
  controller.open(head);
  preloadReplay();
  const end = () => {
    listening.abort();
    retry.cancel();
    unsaved.delete(scope);
    void controller.close();
  };
  /** Ends an autosave that no designer shows, once it has nothing left to save. */
  function endUnseen() {
    if (!shown && !controller.hasLocalWork && !listening.signal.aborted) end();
  }
  const finish = async () => {
    // The canvas detaches in the same unmount and hands over its last edit first.
    await Promise.resolve();
    shown = undefined;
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
    stopped: Promise.resolve(false),
    stop() {
      unsaved.set(scope, autosave);
      autosave.stopped = finish();
      return autosave.stopped;
    },
    reopen(next) {
      shown = next;
      unsaved.delete(scope);
      controller.reshow();
      // The author may have signed in again in this very tab.
      if (controller.needsSignIn) resume();
      return autosave;
    },
    end,
  };
  return autosave;
}
