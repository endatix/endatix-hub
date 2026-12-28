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
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import { inTime } from "@/lib/utils/in-time";
import { useUnmountSignal } from "../publish-form/use-unmount-signal";
import { describeFormAccess } from "../share-form/form-access";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { SENT_WITHIN_MS } from "../edit-draft/time-limits";
import { saveFormAccessAction } from "./save-form-access.action";
import type { FormAccessSource } from "./use-form-access";
import type { AccessChoice, SaveAccessReply, WhoCanOpen } from "./who-can-open";

/** Why the last choice was not saved. */
export type AccessProblem =
  | Extract<SaveAccessReply, { kind: "refused" }>
  /** `choice` is what "Try again" sends. */
  | { kind: "unreachable"; choice: AccessChoice };

const NOT_REACHED =
  "The server could not be reached, so your choice may or may not be saved.";

/** What the author has picked so far; nothing is preselected. */
export type AccessDraft = { isPublic?: boolean; limitOnePerUser: boolean };

export const LIMIT_IS_ON =
  "One response per person is on. It can't be turned off.";

const NOTHING: AccessDraft = { limitOnePerUser: false };

export const problemText = (problem: AccessProblem) =>
  problem.kind === "unreachable" ? NOT_REACHED : problem.message;

/** Sends the choice once. The browser has its own limit: a dropped connection may never say so. */
const sendChoice = (
  owner: DesignerOwner,
  choice: AccessChoice,
): Promise<SaveAccessReply> =>
  inTime<SaveAccessReply>(
    saveFormAccessAction(owner, choice).catch((error) =>
      isHubUpdated(error)
        ? { kind: "refused", message: HUB_UPDATED }
        : { kind: "unreachable" },
    ),
    SENT_WITHIN_MS,
    { kind: "unreachable" },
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

/** Who can open the form, read once it is live. */
function useAccessRead(access: FormAccessSource, isLive: boolean) {
  const signal = useUnmountSignal();
  /** `null`: it could not be read. */
  const [known, setKnown] = useState<WhoCanOpen | null>();
  const [refusal, setRefusal] = useState<string>();
  /** An answer to a choice was lost and nothing was read since that shows or replaces it. */
  const isUnconfirmed = useRef(false);
  const readAgain = useCallback(async () => {
    const now = await access.read();
    if (now) isUnconfirmed.current = false;
    setKnown((before) => now ?? before ?? null);
    setRefusal(access.refusal());
    return now;
  }, [access]);
  useEffect(() => {
    if (isLive) void readAgain();
  }, [isLive, readAgain]);
  return { known, refusal, setKnown, isUnconfirmed, readAgain, signal };
}

type WhoCanOpenOptions = {
  owner: DesignerOwner;
  /** Named in what is said after closing: the author may be on another page by then. */
  formName: string;
  isLive: boolean;
  /** The form went live for the first time, so its author may still have to choose. */
  isFirst: boolean;
  /** What shows the question has loaded. */
  canAsk: boolean;
  /** Whether the dialog is open: a closing one keeps its content for a moment. */
  isShown: RefObject<boolean>;
  access: FormAccessSource;
};

/** Says after closing that the only choice was not saved, or may not be. */
function tellClosed(
  formName: string,
  reply: Exclude<SaveAccessReply, { kind: "saved" }>,
) {
  const isLost = reply.kind === "unreachable";
  toast.error({
    title: isLost
      ? `We could not confirm who can open "${formName}"`
      : `Your choice of who can open "${formName}" was not saved`,
    description: isLost ? NOT_REACHED : reply.message,
  });
}

const isSameAccess = (one: WhoCanOpen, other: WhoCanOpen) =>
  one.access.isEnabled === other.access.isEnabled &&
  one.access.isPublic === other.access.isPublic &&
  one.access.limitOnePerUser === other.access.limitOnePerUser;

/** Says after closing what the last read shows: once an answer was lost, no single choice tells it. */
function tellLastRead(
  formName: string,
  now: WhoCanOpen | null,
  refusal?: string,
) {
  if (!now)
    return toast.error({
      title: `We could not confirm who can open "${formName}"`,
      description:
        refusal ??
        "An answer from the server was lost. The form's settings show who can open it.",
    });
  const { text } = describeFormAccess(now.access);
  toast.info({
    title: `Who can open "${formName}" now`,
    description: now.access.limitOnePerUser ? `${text} ${LIMIT_IS_ON}` : text,
  });
}

type SentChoice = {
  reply: SaveAccessReply;
  /** The choice counts: it was saved, or the form reads as chosen. */
  isSaved: boolean;
  now: WhoCanOpen | null;
  refusal?: string;
  /** The answer to an earlier choice was lost. */
  wasUnconfirmed: boolean;
};

/** Says after closing how the last choice ended; one that was saved needs no message. */
function tellAfterClosing(
  formName: string,
  { reply, isSaved, now, refusal, wasUnconfirmed }: SentChoice,
) {
  if (wasUnconfirmed) tellLastRead(formName, now, refusal);
  else if (!isSaved && reply.kind !== "saved") tellClosed(formName, reply);
}

/** Reads the form, and tells it unless the author last saw just that. */
async function tellUnlessSeen(
  formName: string,
  access: FormAccessSource,
  lastSeen: WhoCanOpen | null | undefined,
) {
  const now = await access.read();
  if (!now || !lastSeen || !isSameAccess(now, lastSeen))
    tellLastRead(formName, now, access.refusal());
}

/** Says who can open a form that is live, and asks its author after the first publish. */
export function useWhoCanOpen({
  owner,
  formName,
  isLive,
  isFirst,
  canAsk,
  isShown,
  access,
}: WhoCanOpenOptions) {
  const read = useAccessRead(access, isLive);
  const { known, setKnown, isUnconfirmed, readAgain, signal } = read;
  const [isAnswered, setIsAnswered] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<AccessProblem>();
  const [draft, setDraft] = useState(NOTHING);
  const isSending = useRef(false);
  const onClosed = useEffectEvent(() => {
    // A choice that is still being sent is read, and told, once it is answered.
    if (isUnconfirmed.current && !isSending.current)
      void tellUnlessSeen(formName, access, known);
  });
  useEffect(() => () => onClosed(), []);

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

  const isClosed = () => signal().aborted || !isShown.current;

  /** Sends the choice, then reads the form: an answer can be lost, and a colleague may have changed it. */
  const send = async (choice: AccessChoice) => {
    const wasUnconfirmed = isUnconfirmed.current;
    const reply = await sendChoice(owner, choice);
    if (reply.kind === "saved") access.saved(choice.isPublic);
    const now = await readAgain();
    const isSaved =
      reply.kind === "saved" || (!!now && isAsChosen(now, choice));
    if (isClosed()) {
      isUnconfirmed.current = false;
      const refusal = access.refusal();
      const sent = { reply, isSaved, now, refusal, wasUnconfirmed };
      return tellAfterClosing(formName, sent);
    }
    if (isSaved) {
      // After a lost answer the limit may be on, so it is not guessed.
      const isLimitKnown = !isUnconfirmed.current;
      if (!now)
        setKnown((before) =>
          before && isLimitKnown ? withChoice(before, choice) : null,
        );
      setIsAnswered(true);
      return setProblem(undefined);
    }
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
    /** Why it could not be read, when the server turned the author away. */
    refusal: read.refusal,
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
