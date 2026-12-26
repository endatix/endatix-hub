"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { toast } from "@/components/ui/toast";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import { useUnmountSignal } from "../publish-form/use-unmount-signal";
import { saveFormAccessAction } from "./save-form-access.action";
import {
  fetchWhoCanOpen,
  type AccessChoice,
  type SaveAccessReply,
  type WhoCanOpen,
} from "./who-can-open";

/** Why the last choice was not saved. */
export type AccessProblem =
  | Extract<SaveAccessReply, { kind: "refused" }>
  /** `choice` is what "Try again" sends. */
  | { kind: "unreachable"; choice: AccessChoice };

const NOT_REACHED =
  "The server could not be reached, so your choice may or may not be saved.";

/** What the author has picked so far; nothing is preselected. */
export type AccessDraft = { isPublic?: boolean; limitOnePerUser: boolean };

const NOTHING: AccessDraft = { limitOnePerUser: false };

export const problemText = (problem: AccessProblem) =>
  problem.kind === "unreachable" ? NOT_REACHED : problem.message;

const sendChoice = (
  formId: string,
  choice: AccessChoice,
): Promise<SaveAccessReply> =>
  saveFormAccessAction(formId, choice).catch((error) =>
    isHubUpdated(error)
      ? { kind: "refused", message: HUB_UPDATED }
      : { kind: "unreachable" },
  );

const limitOf = (choice: AccessChoice) =>
  !choice.isPublic && !!choice.limitOnePerUser;

const isAsChosen = ({ access }: WhoCanOpen, choice: AccessChoice) =>
  access.isPublic === choice.isPublic &&
  access.limitOnePerUser === limitOf(choice);

/** What a saved choice made of the access when that cannot be read. A limit is never turned off. */
const withChoice = (before: WhoCanOpen, choice: AccessChoice): WhoCanOpen => ({
  ...before,
  access: {
    ...before.access,
    isPublic: choice.isPublic,
    limitOnePerUser: before.access.limitOnePerUser || limitOf(choice),
  },
});

/** Who can open the form, read once it is live; `onRead` tells the page and must be stable. */
function useAccessRead(
  formId: string,
  isLive: boolean,
  onRead: (isPublic: boolean) => void,
) {
  const signal = useUnmountSignal();
  /** `null`: it could not be read. */
  const [known, setKnown] = useState<WhoCanOpen | null>();
  /** Only the latest read counts: an earlier one can be from before a save. */
  const reads = useRef(0);
  /** An answer to a choice was lost and nothing was read since that shows or replaces it. */
  const isUnconfirmed = useRef(false);
  const readAgain = useCallback(async () => {
    const mine = ++reads.current;
    const now = await fetchWhoCanOpen(formId);
    if (signal().aborted || mine !== reads.current) return null;
    if (now) {
      isUnconfirmed.current = false;
      onRead(now.access.isPublic);
    }
    setKnown((before) => now ?? before ?? null);
    return now;
  }, [formId, signal, onRead]);
  useEffect(() => {
    if (isLive) void readAgain();
  }, [isLive, readAgain]);
  return { known, setKnown, isUnconfirmed, readAgain, signal };
}

type WhoCanOpenOptions = {
  formId: string;
  isLive: boolean;
  /** The form went live for the first time, so its author may still have to choose. */
  isFirst: boolean;
  /** What shows the question has loaded. */
  canAsk: boolean;
  /** Whether the dialog is open: a closing one keeps its content for a moment. */
  isShown: RefObject<boolean>;
  /** Who can open the form was saved or read. Must be stable. */
  onAccess: (isPublic: boolean) => void;
};

function tellClosed(reply: Exclude<SaveAccessReply, { kind: "saved" }>) {
  const isLost = reply.kind === "unreachable";
  toast.error({
    title: isLost
      ? "We could not confirm who can open the form"
      : "Who can open the form was not saved",
    description: isLost ? NOT_REACHED : reply.message,
  });
}

/** Says who can open a form that is live, and asks its author after the first publish. */
export function useWhoCanOpen({
  formId,
  isLive,
  isFirst,
  canAsk,
  isShown,
  onAccess,
}: WhoCanOpenOptions) {
  const read = useAccessRead(formId, isLive, onAccess);
  const { known, setKnown, isUnconfirmed, readAgain, signal } = read;
  const [isAnswered, setIsAnswered] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<AccessProblem>();
  const [draft, setDraft] = useState(NOTHING);
  const isSending = useRef(false);

  const isUndecided =
    !!known?.settingsHref &&
    known.access.isEnabled &&
    !known.access.isPublic &&
    !known.access.limitOnePerUser;

  /** Forgets what was read, which may be wrong, and reads it. */
  const readAnew = async () => {
    setKnown(undefined);
    await readAgain();
  };

  const pick = (next: AccessDraft) => {
    setDraft(next);
    setProblem(undefined);
  };

  /** Sends the choice, then reads the form: an answer can be lost, and a colleague may have changed it. */
  const send = async (choice: AccessChoice) => {
    const reply = await sendChoice(formId, choice);
    if (reply.kind === "saved") onAccess(choice.isPublic);
    const now = signal().aborted ? null : await readAgain();
    const hasArrived =
      reply.kind === "unreachable" && !!now && isAsChosen(now, choice);
    if (reply.kind === "saved" || hasArrived) {
      // After a lost answer the limit may be on, so it is not guessed.
      const isLimitKnown = !isUnconfirmed.current;
      if (!now)
        setKnown((before) =>
          before && isLimitKnown ? withChoice(before, choice) : null,
        );
      setIsAnswered(true);
      return setProblem(undefined);
    }
    if (signal().aborted || !isShown.current) return tellClosed(reply);
    if (reply.kind === "unreachable") {
      // What was read may be from before the choice arrives.
      isUnconfirmed.current = true;
      return setProblem({ kind: "unreachable", choice });
    }
    setDraft(NOTHING);
    setProblem(reply);
  };

  const save = async (choice: AccessChoice) => {
    if (isSending.current) return;
    isSending.current = true;
    setIsSaving(true);
    await send(choice);
    isSending.current = false;
    setIsSaving(false);
  };

  const skip = () => {
    setIsAnswered(true);
    setProblem(undefined);
    // The choice may have arrived after all.
    if (isUnconfirmed.current) void readAnew();
  };

  return {
    known,
    readAnew,
    isAsking: canAsk && isLive && isFirst && isUndecided && !isAnswered,
    isSaving,
    problem,
    draft,
    pick,
    save,
    skip,
  };
}

export type WhoCanOpenQuestion = ReturnType<typeof useWhoCanOpen>;
