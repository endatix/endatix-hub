"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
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
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { discardDraftAction } from "./discard-draft.action";

const UNREADABLE = "Could not read the draft. Try again.";
const NO_LIVE = "This form has no live version to go back to.";
const UNSAVED =
  "The draft has a change that is not saved yet. Try again once it is.";

export type DiscardView =
  | { step: "closed" }
  | { step: "reading" }
  | { step: "asking"; head: FormDraft }
  | { step: "discarding"; head: FormDraft }
  /** The draft or the live form is not the one this designer read: someone saved or published it. */
  | { step: "moved"; head: FormDraft }
  | { step: "failed"; message: string };

type DiscardOptions = {
  owner: DesignerOwner;
  controller?: DraftAutosave;
  /** The draft as last saved from, or loaded into, this designer. */
  latest: RefObject<FormDraft>;
  readDraft: () => Promise<Result<FormDraft>>;
  onHubUpdated: () => void;
};

/** The live version that the draft names; `undefined` when there is none to go back to. */
function liveTargetOf({ activeNumber, liveTargetToken }: FormDraft) {
  if (!activeNumber || !liveTargetToken) return undefined;
  return { publishedNumber: activeNumber, liveTargetToken };
}

/** What to ask about the draft as it is saved now. */
function viewOf(read: Result<FormDraft>, own: FormDraft): DiscardView {
  if (Result.isError(read)) return { step: "failed", message: read.message };
  const head = read.value;
  if (!sameObservation(head, own) || !head.hasUnpublishedChanges)
    return { step: "moved", head };
  if (!liveTargetOf(head)) return { step: "failed", message: NO_LIVE };
  return { step: "asking", head };
}

/** Takes the draft back to the live form, once the author has said yes to it. */
export function useDiscardDraft({
  owner,
  controller,
  latest,
  readDraft,
  onHubUpdated,
}: DiscardOptions) {
  const [view, setView] = useState<DiscardView>({ step: "closed" });
  /** The latest opening: an answer to an earlier one is dropped. */
  const opening = useRef(0);

  const open = useCallback(async () => {
    const mine = ++opening.current;
    setView({ step: "reading" });
    // The draft on screen can lack the live version's token: a save's answer has none.
    const read = await readDraft().catch((error) =>
      Result.error<FormDraft>(isHubUpdated(error) ? HUB_UPDATED : UNREADABLE),
    );
    if (mine === opening.current) setView(viewOf(read, latest.current));
  }, [readDraft, latest]);

  const close = useCallback(() => {
    opening.current++;
    setView({ step: "closed" });
  }, []);

  const send = useCallback(
    (reviewed: GuardedDiscard): Promise<DiscardResult> =>
      discardDraftAction(owner, reviewed).catch((error) => {
        if (!isHubUpdated(error)) throw error;
        onHubUpdated();
        return { kind: "outdated", message: HUB_UPDATED };
      }),
    [owner, onHubUpdated],
  );

  const confirm = useCallback(async () => {
    const head = view.step === "asking" ? view.head : undefined;
    const liveTarget = head && liveTargetOf(head);
    if (!head || !liveTarget || !controller) return;
    if (controller.hasLocalWork)
      return setView({ step: "failed", message: UNSAVED });
    setView({ step: "discarding", head });
    const result = await controller.discard(head, (observed) =>
      send({ ...observed, liveTarget }),
    );
    if (result.kind === "stale" && result.head)
      return setView({ step: "moved", head: result.head });
    if (result.kind !== "saved")
      return setView({
        step: "failed",
        message: "message" in result ? result.message : UNREADABLE,
      });
    toast.success(`The draft is back to v${liveTarget.publishedNumber}.`);
    close();
  }, [view, controller, send, close]);

  /** Shows the draft that was saved meanwhile. */
  const reload = useCallback(async () => {
    if (view.step !== "moved") return;
    close();
    await controller?.refreshPublishedHead(view.head);
  }, [view, controller, close]);

  return { view, open, close, confirm, reload };
}

export type DiscardDraft = ReturnType<typeof useDiscardDraft>;
