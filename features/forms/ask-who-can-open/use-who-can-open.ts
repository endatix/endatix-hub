"use client";

import { useCallback, useEffect, useState } from "react";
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
  "The server could not be reached, so your choice may not be saved.";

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

/** The form's access, read once the form is live. */
function useAccessRead(formId: string, isLive: boolean) {
  const signal = useUnmountSignal();
  /** `null`: it could not be read. */
  const [known, setKnown] = useState<WhoCanOpen | null>();
  const readAgain = useCallback(async () => {
    const now = await fetchWhoCanOpen(formId);
    if (!signal().aborted) setKnown((before) => now ?? before ?? null);
  }, [formId, signal]);
  useEffect(() => {
    if (isLive) void readAgain();
  }, [isLive, readAgain]);
  return { known, setKnown, readAgain, signal };
}

type WhoCanOpenOptions = {
  formId: string;
  isLive: boolean;
  /** The form went live for the first time, so its author may still have to choose. */
  isFirst: boolean;
  onSaved: (isPublic: boolean) => void;
};

/** Says who can open a form that is live, and asks its author after the first publish. */
export function useWhoCanOpen({
  formId,
  isLive,
  isFirst,
  onSaved,
}: WhoCanOpenOptions) {
  const { known, setKnown, readAgain, signal } = useAccessRead(formId, isLive);
  const [isAnswered, setIsAnswered] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<AccessProblem>();
  const [draft, setDraft] = useState(NOTHING);

  const isUndecided =
    !!known?.settingsHref &&
    known.access.isEnabled &&
    !known.access.isPublic &&
    !known.access.limitOnePerUser;

  const pick = (next: AccessDraft) => {
    setDraft(next);
    setProblem(undefined);
  };

  const settleReply = async (reply: SaveAccessReply, choice: AccessChoice) => {
    if (reply.kind === "saved") {
      onSaved(choice.isPublic);
      const limitOnePerUser = !choice.isPublic && !!choice.limitOnePerUser;
      const { isPublic } = choice;
      setKnown(
        (before) =>
          before && {
            ...before,
            access: { ...before.access, isPublic, limitOnePerUser },
          },
      );
      setIsAnswered(true);
      setProblem(undefined);
      return;
    }
    if (reply.kind === "unreachable")
      return setProblem({ kind: "unreachable", choice });
    // The form may have changed since it was read.
    await readAgain();
    setDraft(NOTHING);
    setProblem(reply);
  };

  const save = async (choice: AccessChoice) => {
    setIsSaving(true);
    const reply = await sendChoice(formId, choice);
    if (!signal().aborted) {
      await settleReply(reply, choice);
      return setIsSaving(false);
    }
    // The dialog was closed meanwhile.
    if (reply.kind === "saved") return onSaved(choice.isPublic);
    toast.error({
      title: "Who can open the form was not saved",
      description: reply.kind === "unreachable" ? NOT_REACHED : reply.message,
    });
  };

  return {
    known,
    readAgain,
    isAsking: isLive && isFirst && isUndecided && !isAnswered,
    isSaving,
    problem,
    draft,
    pick,
    save,
    skip: () => {
      setIsAnswered(true);
      setProblem(undefined);
    },
  };
}

export type WhoCanOpenQuestion = ReturnType<typeof useWhoCanOpen>;
