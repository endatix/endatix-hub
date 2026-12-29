"use client";

import { useCallback, useRef } from "react";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import { inTime } from "@/lib/utils/in-time";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { SENT_WITHIN_MS } from "../edit-draft/time-limits";
import { saveFormAccessAction } from "./save-form-access.action";
import type { AccessChoice, SaveAccessReply } from "./who-can-open";

export type LateAnswer = {
  choice: AccessChoice;
  reply: SaveAccessReply;
  /** No choice was sent after this one. */
  isNewest: boolean;
};

const failed = (error: unknown): SaveAccessReply =>
  isHubUpdated(error)
    ? { kind: "refused", message: HUB_UPDATED }
    : { kind: "unreachable" };

/**
 * Sends each choice once. The browser has its own limit, because a dropped connection may never say so.
 * An answer that comes after it goes to `onLate`, also when the author has left the page.
 */
export function useSendChoice(owner: DesignerOwner) {
  const sent = useRef(0);
  const unanswered = useRef(0);
  const send = useCallback(
    async (
      choice: AccessChoice,
      onLate: (late: LateAnswer) => void,
    ): Promise<SaveAccessReply> => {
      const mine = ++sent.current;
      unanswered.current++;
      let answer: SaveAccessReply | undefined;
      let isLate = false;
      const answered = saveFormAccessAction(owner, choice)
        .catch(failed)
        .then((reply) => {
          unanswered.current--;
          answer = reply;
          if (isLate)
            onLate({ choice, reply, isNewest: mine === sent.current });
        });
      await inTime(answered, SENT_WITHIN_MS, undefined);
      if (answer) return answer;
      isLate = true;
      return { kind: "unreachable" };
    },
    [owner],
  );
  /** Whether a choice may still arrive, or already did, without an answer so far. */
  const hasUnanswered = useCallback(() => unanswered.current > 0, []);
  return { send, hasUnanswered };
}
