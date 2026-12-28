"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { accessTeller, NOT_REACHED } from "./tell-who-can-open";
import {
  isUndecided,
  useAccessRead,
  type AccessReading,
} from "./use-access-read";
import type { FormAccessSource } from "./use-form-access";
import { useSendChoice, type LateAnswer } from "./use-send-choice";
import type { AccessChoice, SaveAccessReply, WhoCanOpen } from "./who-can-open";

/** Why the last choice was not saved. */
export type AccessProblem =
  | Extract<SaveAccessReply, { kind: "refused" }>
  /** `choice` is what "Try again" sends. */
  | { kind: "unreachable"; choice: AccessChoice };

/** What the author has picked so far; nothing is preselected. */
export type AccessDraft = { isPublic?: boolean; limitOnePerUser: boolean };

const NOTHING: AccessDraft = { limitOnePerUser: false };

export const problemText = (problem: AccessProblem) =>
  problem.kind === "unreachable" ? NOT_REACHED : problem.message;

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

/** What the author has picked, and why the last choice did not count. */
function useAnswer(setIsAnswered: (isAnswered: boolean) => void) {
  const [draft, setDraft] = useState(NOTHING);
  const [problem, setProblem] = useState<AccessProblem>();
  /** The choice that "Try again" sends. */
  const offered = useRef<AccessChoice>(undefined);
  const showProblem = (next?: AccessProblem) => {
    offered.current = next?.kind === "unreachable" ? next.choice : undefined;
    setProblem(next);
  };
  return {
    draft,
    problem,
    pick: (next: AccessDraft) => {
      setDraft(next);
      showProblem();
    },
    isOffered: (choice: AccessChoice) => offered.current === choice,
    offerAgain: (choice: AccessChoice) =>
      showProblem({ kind: "unreachable", choice }),
    refuse: (reply: AccessProblem & { kind: "refused" }) => {
      setDraft(NOTHING);
      showProblem(reply);
    },
    end: () => {
      setIsAnswered(true);
      showProblem();
    },
  };
}

/** Whether a choice that got no answer may still count, and what is said about it after closing. */
function useDoubt(
  { owner, formName, access }: WhoCanOpenOptions,
  { seen, readAgain }: AccessReading,
) {
  const { send, hasUnanswered } = useSendChoice(owner);
  /** The answer to the last choice was lost, and the form does not read as chosen. */
  const isLost = useRef(false);
  /** Reads the form after an answer, which can be lost; a colleague may have changed the form too. */
  const readAfter = async (choice: AccessChoice, reply: SaveAccessReply) => {
    const now = await readAgain();
    const isSaved =
      reply.kind === "saved" || (!!now && isAsChosen(now, choice));
    // What was read may be from before the choice arrives.
    if (!isSaved && reply.kind === "unreachable") isLost.current = true;
    else if (now) isLost.current = false;
    return { now, isSaved };
  };
  return {
    send,
    readAfter,
    hasUnanswered,
    isUnconfirmed: () => isLost.current || hasUnanswered(),
    tell: accessTeller({ formName, access, seen, hasUnanswered }),
  };
}

/** The author's choice, from picking it to its answer, also one that comes late. */
function useChoice(options: WhoCanOpenOptions, reading: AccessReading) {
  const { access } = options;
  const { show, isClosed, readAnew } = reading;
  const doubt = useDoubt(options, reading);
  const { readAfter, isUnconfirmed, tell } = doubt;
  const answer = useAnswer(reading.setIsAnswered);
  const [isSaving, setIsSaving] = useState(false);
  const isSending = useRef(false);
  /** Said after closing how the choice that was being sent ended. */
  const isReported = useRef(false);

  const onClosed = useEffectEvent(() => {
    // A choice that is still being sent is read, and told, once it is answered.
    if (isUnconfirmed() && !isSending.current && !isReported.current)
      void tell.closed();
  });
  useEffect(() => () => onClosed(), []);

  /** An answer that came after the author could go on. It sends nothing, and what the form reads counts. */
  const onLate = async ({ choice, reply, isNewest }: LateAnswer) => {
    if (reply.kind === "saved" && isNewest) access.saved(choice.isPublic);
    const { now, isSaved } = await readAfter(choice, reply);
    if (isClosed()) return tell.late(now);
    // The answer to the newer choice shows what came of both.
    if (isSending.current) return;
    if (!now && isSaved) show(() => null);
    if (answer.isOffered(choice))
      settleLate(isSaved ? { kind: "saved" } : reply);
  };
  const settleLate = (reply: SaveAccessReply) => {
    if (reply.kind === "saved") answer.end();
    else if (reply.kind === "refused" && !doubt.hasUnanswered())
      answer.refuse(reply);
  };

  const send = async (choice: AccessChoice) => {
    const wasUnconfirmed = isUnconfirmed();
    const reply = await doubt.send(choice, (late) => void onLate(late));
    if (reply.kind === "saved") access.saved(choice.isPublic);
    const { now, isSaved } = await readAfter(choice, reply);
    if (isClosed()) {
      isReported.current = true;
      return tell.sent({ reply, isSaved, now, wasUnconfirmed });
    }
    if (!isSaved && reply.kind === "refused") return answer.refuse(reply);
    if (!isSaved) return answer.offerAgain(choice);
    // While an answer is missing the limit may be on, so it is not guessed.
    if (!now)
      show((before) =>
        before && !isUnconfirmed() ? withChoice(before, choice) : null,
      );
    answer.end();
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
    answer.end();
    // The choice may have arrived after all.
    if (isUnconfirmed()) void readAnew();
  };

  const { draft, problem, pick } = answer;
  return { isSaving, problem, draft, pick, save, skip };
}

/** Says who can open a form that is live, and asks its author after the first publish. */
export function useWhoCanOpen(options: WhoCanOpenOptions) {
  const { isLive, isFirst, canAsk } = options;
  const reading = useAccessRead(options);
  const { known, refusal, readAnew, isAnswered } = reading;
  const choice = useChoice(options, reading);
  const isOpen = !!known && isUndecided(known) && !isAnswered;
  return {
    known,
    /** Why it could not be read, when the server turned the author away. */
    refusal,
    readAnew,
    isAsking: canAsk && isLive && isFirst && (isOpen || choice.isSaving),
    ...choice,
  };
}

export type WhoCanOpenQuestion = ReturnType<typeof useWhoCanOpen>;
