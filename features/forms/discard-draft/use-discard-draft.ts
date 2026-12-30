"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
} from "react";
import { toast } from "@/components/ui/toast";
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { GuardedDiscard } from "@/lib/endatix-api/forms/drafts";
import type { FormPublication } from "@/lib/endatix-api/forms/publication-types";
import { Result } from "@/lib/result";
import type {
  DiscardResult,
  DraftAutosave,
} from "@/lib/survey-features/draft-autosave/controller";
import { deleteLeftCopies } from "@/lib/survey-features/draft-autosave/draft-copies";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import { inTime } from "@/lib/utils/in-time";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { rememberDraft } from "../edit-draft/newest-draft";
import type { TextKeeper } from "../edit-draft/text-keeper";
import { NO_ANSWER, SENT_WITHIN_MS } from "../edit-draft/time-limits";
import { useRunningPublication } from "../publish-form/use-running-publication";
import { discardDraftAction } from "./discard-draft.action";
import { PUBLISHING } from "./discard-refused";

const UNREADABLE = "Could not read the draft. Try again.";
const NO_LIVE = "This form has no live version to go back to.";
const PUBLISHING_UNSURE =
  "This form is being published. Check the draft once that has ended.";
const OFFLINE = "You are offline. Try again once you are back online.";
const NOT_SHOWN = "The draft could not be shown here.";
const NOT_CHECKED =
  "Could not check whether this form is being published. Try again.";
/** Only a small read. */
const CHECKED_WITHIN_MS = 10_000;
const UNSAVED =
  "The draft has a change that is not saved yet. Try again once it is.";

export type DiscardView =
  | { step: "closed" }
  | { step: "reading" }
  /** `isUnsure`: an earlier discard of the same draft may still go through. */
  | { step: "asking"; head: FormDraft; isUnsure?: boolean }
  | { step: "discarding"; head: FormDraft; isUnsure?: boolean }
  /** The draft or the live form is not the one this designer read: someone saved or published it. */
  | { step: "moved"; head: FormDraft; isLoading?: boolean; isUnsure?: boolean }
  /** The server may have discarded the changes, but its answer did not arrive. `message`: why that is still not known. */
  | { step: "unconfirmed"; message?: string; isOutdated?: boolean }
  /** Nothing was discarded. `isOutdated`: only a page reload helps. */
  | { step: "failed"; message: string; isOutdated?: boolean };

type DiscardOptions = {
  owner: DesignerOwner;
  controller?: DraftAutosave;
  /** The draft as last saved from, or loaded into, this designer. */
  latest: RefObject<FormDraft>;
  /** Whether the dialog is open, also before React renders it. */
  isShown: RefObject<boolean>;
  /** The author has to settle a conflict first. */
  isPaused: boolean;
  readDraft: () => Promise<Result<FormDraft>>;
  onHubUpdated: () => void;
  /** Takes away the offer of what the discard deletes. */
  dismissSetAside?: () => void;
  keptText?: Pick<TextKeeper, "dropAll">;
};

const failed = (message: string): DiscardView => ({
  step: "failed",
  message,
  isOutdated: message === HUB_UPDATED,
});

/** The live version that the draft names; `undefined` when there is none to go back to. */
function liveTargetOf({ activeNumber, liveTargetToken }: FormDraft) {
  if (!activeNumber || !liveTargetToken) return undefined;
  return { publishedNumber: activeNumber, liveTargetToken };
}

/** What to ask about the draft as it is saved now. */
function viewOf(read: Result<FormDraft>, own: FormDraft): DiscardView {
  if (Result.isError(read)) return failed(read.message);
  const head = read.value;
  if (!sameObservation(head, own) || !head.hasUnpublishedChanges)
    return { step: "moved", head };
  if (!liveTargetOf(head)) return failed(NO_LIVE);
  return { step: "asking", head };
}

/** `late`: the lookup got no answer in time. */
type RunningPublication = FormPublication | null | "late";

/**
 * Looks for a running publication, and gives up on a slow answer. `null` also stands for a lookup that
 * failed: the discard then goes ahead, since the API itself refuses it while the form is published.
 */
function useTimelyLookup(owner: DesignerOwner) {
  const { find, forget } = useRunningPublication(owner);
  return useCallback(async () => {
    const running = await inTime<RunningPublication>(
      find(),
      CHECKED_WITHIN_MS,
      "late",
    );
    if (running === "late") forget();
    return running;
  }, [find, forget]);
}

/** Why a yes cannot be carried out any more. */
function stoppedBy(controller: DraftAutosave, running: RunningPublication) {
  if (!navigator.onLine) return OFFLINE;
  if (running === "late") return NOT_CHECKED;
  if (running) return PUBLISHING;
  return controller.hasLocalWork ? UNSAVED : undefined;
}

/** How a discard that did not succeed is told. */
function viewAfter(result: Exclude<DiscardResult, { kind: "saved" }>) {
  if (result.kind === "offline") return { step: "unconfirmed" } as const;
  if (result.kind !== "stale") return failed(result.message);
  return result.head
    ? ({ step: "moved", head: result.head } as const)
    : failed(UNREADABLE);
}

/** Sends a yes to the server; a page older than the Hub says so for good. */
function useSend(owner: DesignerOwner, onHubUpdated: () => void) {
  return useCallback(
    async (reviewed: GuardedDiscard): Promise<DiscardResult> => {
      try {
        const answer = discardDraftAction(owner, reviewed).then((result) => {
          // Also when it is late or the author has left: Back would show the page as first read, with the discarded changes.
          if (result.kind === "saved") rememberDraft(owner.scope, result.head);
          return result;
        });
        return await inTime<DiscardResult>(answer, SENT_WITHIN_MS, NO_ANSWER);
      } catch (error) {
        if (!isHubUpdated(error)) throw error;
        onHubUpdated();
        return { kind: "outdated", message: HUB_UPDATED };
      }
    },
    [owner, onHubUpdated],
  );
}

/** The same step, without the claim that nothing was discarded. */
function unsureOf(view: DiscardView): DiscardView {
  if ("head" in view) return { ...view, isUnsure: true };
  if (view.step !== "failed") return view;
  const { message, isOutdated } = view;
  return {
    step: "unconfirmed",
    message: message === PUBLISHING ? PUBLISHING_UNSURE : message,
    isOutdated,
  };
}

/** The dialog's step; `isShown` tells what must wait until it is closed. */
function useDiscardView({
  isShown,
  latest,
}: Pick<DiscardOptions, "isShown" | "latest">) {
  const [view, setView] = useState<DiscardView>({ step: "closed" });
  /**
   * The draft of a discard without an answer. The API can still be working on it, so finding the draft
   * unchanged settles nothing. The doubt also stays when the dialog is closed.
   */
  const doubted = useRef<FormDraft>(undefined);
  const show = useCallback(
    (next: DiscardView) => {
      isShown.current = next.step !== "closed";
      if (next.step === "unconfirmed") doubted.current = latest.current;
      // Once the designer has a newer version, the API refuses a discard of the older one.
      const isUnsure =
        !!doubted.current && sameObservation(doubted.current, latest.current);
      setView(isUnsure ? unsureOf(next) : next);
    },
    [isShown, latest],
  );
  const settle = useCallback(() => {
    doubted.current = undefined;
  }, []);
  return { view, show, settle };
}

/** Takes the draft back to the live form, once the author has said yes to it. */
export function useDiscardDraft({
  owner,
  controller,
  latest,
  isShown,
  isPaused,
  readDraft,
  onHubUpdated,
  dismissSetAside,
  keptText,
}: DiscardOptions) {
  const { view, show, settle } = useDiscardView({ isShown, latest });
  const send = useSend(owner, onHubUpdated);
  const findRunning = useTimelyLookup(owner);
  /** The latest opening: an answer to an earlier one is dropped, also once the author has left. */
  const opening = useRef(0);
  const endTurn = useCallback(() => {
    opening.current++;
  }, []);
  useEffect(() => endTurn, [endTurn]);

  const read = useCallback(
    () =>
      inTime(
        readDraft().catch((error) =>
          Result.error<FormDraft>(
            isHubUpdated(error) ? HUB_UPDATED : UNREADABLE,
          ),
        ),
        SENT_WITHIN_MS,
        Result.error<FormDraft>(UNREADABLE),
      ),
    [readDraft],
  );

  const open = useCallback(async () => {
    const mine = ++opening.current;
    // The author means the draft on screen now, not one that arrives during the read.
    const own = latest.current;
    show({ step: "reading" });
    // The draft on screen can lack the live version's token: a save's answer has none.
    const [saved, running] = await Promise.all([read(), findRunning()]);
    if (mine !== opening.current) return;
    // Without an answer in time the author can still be asked: a yes looks again.
    const isPublishing = running !== null && running !== "late";
    show(isPublishing ? failed(PUBLISHING) : viewOf(saved, own));
  }, [read, findRunning, latest, show]);

  const close = useCallback(() => {
    endTurn();
    show({ step: "closed" });
  }, [endTurn, show]);
  const stopAsking = useEffectEvent(close);
  useEffect(() => {
    if (isPaused) stopAsking();
  }, [isPaused]);

  const discard = async (head: FormDraft, autosave: DraftAutosave) => {
    const liveTarget = liveTargetOf(head);
    if (!liveTarget) return show(failed(NO_LIVE));
    const mine = opening.current;
    const running = await findRunning();
    // The author has left, or has a conflict to settle first.
    if (mine !== opening.current) return;
    const problem = stoppedBy(autosave, running);
    if (problem) return show(failed(problem));
    const result = await autosave.discard(head, (observed) =>
      send({ ...observed, liveTarget }),
    );
    // An edit made meanwhile was kept: the conflict dialog asks about it.
    if (autosave.editingPaused) return close();
    if (result.kind !== "saved") return show(viewAfter(result));
    settle();
    // The author gave up every edit since the live version, also what a closed tab left.
    void deleteLeftCopies(owner.scope).catch(() => {});
    dismissSetAside?.();
    keptText?.dropAll();
    toast.success(`The draft is back to v${liveTarget.publishedNumber}.`);
    close();
  };

  const confirm = async () => {
    if (view.step !== "asking" || !controller) return;
    show({ step: "discarding", head: view.head });
    await discard(view.head, controller).catch(() =>
      show({ step: "unconfirmed", message: NOT_SHOWN }),
    );
  };

  /** Shows the draft as it is saved now, not as it was when it turned out to have moved. */
  const reload = async () => {
    if (view.step !== "moved" || view.isLoading) return;
    const mine = ++opening.current;
    show({ ...view, isLoading: true });
    const saved = await read();
    if (mine !== opening.current) return;
    if (Result.isError(saved)) return show(failed(saved.message));
    const isOnCanvas = await controller
      ?.refreshPublishedHead(saved.value)
      .catch(() => false);
    if (isOnCanvas === false) return show(failed(NOT_SHOWN));
    settle();
    close();
  };

  return { view, open, close, confirm, reload };
}

export type DiscardDraft = ReturnType<typeof useDiscardDraft>;
