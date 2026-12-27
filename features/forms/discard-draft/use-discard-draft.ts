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
import { Result } from "@/lib/result";
import type {
  DiscardResult,
  DraftAutosave,
} from "@/lib/survey-features/draft-autosave/controller";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import { inTime } from "@/lib/utils/in-time";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { rememberDraft } from "../edit-draft/newest-draft";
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
const UNSAVED =
  "The draft has a change that is not saved yet. Try again once it is.";

export type DiscardView =
  | { step: "closed" }
  | { step: "reading" }
  | { step: "asking"; head: FormDraft }
  | { step: "discarding"; head: FormDraft }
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

/** Why a yes cannot be carried out any more. */
function stoppedBy(controller: DraftAutosave, isPublishing: boolean) {
  if (!navigator.onLine) return OFFLINE;
  if (isPublishing) return PUBLISHING;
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
  if (view.step === "moved") return { ...view, isUnsure: true };
  if (view.step !== "failed") return view;
  const { message, isOutdated } = view;
  return {
    step: "unconfirmed",
    message: message === PUBLISHING ? PUBLISHING_UNSURE : message,
    isOutdated,
  };
}

/** The dialog's step; `isShown` tells what must wait until it is closed. */
function useDiscardView(isShown: RefObject<boolean>) {
  const [view, setView] = useState<DiscardView>({ step: "closed" });
  /** An earlier discard may have gone through. It stays so until the draft was read, also in a dialog opened again. */
  const isUnsure = useRef(false);
  const show = useCallback(
    (next: DiscardView) => {
      isShown.current = next.step !== "closed";
      if (next.step === "unconfirmed") isUnsure.current = true;
      // The draft is still the one on screen: nothing was discarded.
      if (next.step === "asking") isUnsure.current = false;
      setView(isUnsure.current ? unsureOf(next) : next);
    },
    [isShown],
  );
  const settle = useCallback(() => {
    isUnsure.current = false;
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
}: DiscardOptions) {
  const { view, show, settle } = useDiscardView(isShown);
  const send = useSend(owner, onHubUpdated);
  const { find: findRunning } = useRunningPublication(owner.formId);
  /** The latest opening: an answer to an earlier one is dropped. */
  const opening = useRef(0);

  const read = useCallback(
    () =>
      readDraft().catch((error) =>
        Result.error<FormDraft>(isHubUpdated(error) ? HUB_UPDATED : UNREADABLE),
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
    show(running ? failed(PUBLISHING) : viewOf(saved, own));
  }, [read, findRunning, latest, show]);

  const close = useCallback(() => {
    opening.current++;
    show({ step: "closed" });
  }, [show]);
  const stopAsking = useEffectEvent(close);
  useEffect(() => {
    if (isPaused) stopAsking();
  }, [isPaused]);

  const discard = async (head: FormDraft, autosave: DraftAutosave) => {
    const liveTarget = liveTargetOf(head);
    if (!liveTarget) return show(failed(NO_LIVE));
    const problem = stoppedBy(autosave, !!(await findRunning()));
    if (problem) return show(failed(problem));
    const result = await autosave.discard(head, (observed) =>
      send({ ...observed, liveTarget }),
    );
    // An edit made meanwhile was kept: the conflict dialog asks about it.
    if (autosave.editingPaused) return close();
    if (result.kind !== "saved") return show(viewAfter(result));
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
    if (isOnCanvas === false)
      return show({ step: "unconfirmed", message: NOT_SHOWN });
    settle();
    close();
  };

  return { view, open, close, confirm, reload };
}

export type DiscardDraft = ReturnType<typeof useDiscardDraft>;
