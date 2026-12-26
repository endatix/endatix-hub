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
import { preloadReplay } from "@/lib/survey-features/draft-autosave/journal-batch";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import type { DesignerOwner } from "./designer-access.server";
import { rememberDraft } from "./newest-draft";
import { saveDraftAction } from "./save-draft.action";

const FIRST_RETRY_MS = 5_000;
const LAST_RETRY_MS = 60_000;

/** Autosaves that still send their last edit after their page closed, by scope. */
const stopping = new Map<string, Promise<unknown>>();

/** Ends once the draft's previous designer in this tab has sent its last edit; `undefined` when none is sending. */
export function earlierSave(scope: string) {
  return stopping.get(scope);
}

type Bindings = {
  change(view: DraftView): void;
  /** Shows a draft that the autosave took over from the server. */
  load(jsonData: string): void;
};

export type OpenAutosave = {
  controller: DraftAutosave;
  /** Sends what is left, then stops; true when some of it did not reach the server. */
  stop(): Promise<boolean>;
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

/** Saves the designer's edits to the draft until it is stopped. Nothing is kept on this device. */
export function openAutosave(
  owner: DesignerOwner,
  head: FormDraft,
  bindings: Bindings,
): OpenAutosave {
  // A journal save hashes the survey, which a browser only does on a secure page.
  if (!globalThis.crypto?.subtle) throw new SecureConnectionRequiredError();
  const send = async (request: DraftWrite): Promise<WriteResult> => {
    const reply = await saveDraftAction(owner, request).catch(outdated);
    if (reply.kind !== "acknowledged") return reply;
    const { savedHead } = controller;
    return {
      kind: "saved",
      head: acknowledgedHead(savedHead, request, reply.acknowledgement),
    };
  };
  const resume = () => void controller.resume();
  const retry = retryLater(resume);
  const controller: DraftAutosave = new DraftAutosave(
    DraftAutosave.empty(head),
    {
      sessionId: crypto.randomUUID(),
      persist: () => Promise.resolve(),
      send,
      load: bindings.load,
      online: () => navigator.onLine,
      change(view) {
        rememberDraft(owner.scope, controller.savedHead);
        retry.onChange(view);
        bindings.change(view);
      },
    },
  );
  const returns = new AbortController();
  // Back online, or back in this tab after signing in from another one.
  for (const event of ["online", "offline", "focus"])
    window.addEventListener(event, resume, { signal: returns.signal });
  controller.open(head);
  preloadReplay();
  const finish = async () => {
    returns.abort();
    // The canvas detaches in the same unmount and hands over its last edit first.
    await Promise.resolve();
    // Nothing is published any more once the page is gone.
    controller.release();
    await controller.flush();
    retry.cancel();
    const isLeft = controller.hasLocalWork;
    await controller.close();
    return isLeft;
  };
  return {
    controller,
    stop() {
      const stopped = finish();
      stopping.set(owner.scope, stopped);
      return stopped.finally(() => {
        if (stopping.get(owner.scope) === stopped) stopping.delete(owner.scope);
      });
    },
  };
}
