import type { RefObject } from "react";
import { toast } from "@/components/ui/toast";
import { describeFormAccess } from "../share-form/form-access";
import type { FormAccessSource } from "./use-form-access";
import type { SaveAccessReply, WhoCanOpen } from "./who-can-open";

export const NOT_REACHED =
  "The server could not be reached, so your choice may or may not be saved.";

export const LIMIT_IS_ON =
  "One response per person is on. It can't be turned off.";

/** Whether both say the same about who can open the form. */
const isSameAccess = (one: WhoCanOpen, other: WhoCanOpen) =>
  one.access.isEnabled === other.access.isEnabled &&
  one.access.isPublic === other.access.isPublic &&
  one.access.limitOnePerUser === other.access.limitOnePerUser;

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
  /** The answer to an earlier choice was lost, or is still missing. */
  wasUnconfirmed: boolean;
};

type TellerOptions = {
  formName: string;
  access: FormAccessSource;
  /** What the author last saw or was told; `null` when that was a doubt. */
  seen: RefObject<WhoCanOpen | null | undefined>;
  hasUnanswered: () => boolean;
};

/** What is said after closing. It keeps what the author was told, so nothing is said twice. */
export function accessTeller({
  formName,
  access,
  seen,
  hasUnanswered,
}: TellerOptions) {
  const tellRead = (now: WhoCanOpen | null) => {
    tellLastRead(formName, now, access.refusal());
    seen.current = now;
  };
  const tellDoubt = () => {
    tellClosed(formName, { kind: "unreachable" });
    seen.current = null;
  };
  const isSeen = (now: WhoCanOpen) =>
    !!seen.current && isSameAccess(now, seen.current);
  return {
    /** How the choice ended that was being sent; one that was saved needs no message. */
    sent: ({ reply, isSaved, now, wasUnconfirmed }: SentChoice) => {
      const isLost = !isSaved && reply.kind === "unreachable";
      if (isLost && (hasUnanswered() || !wasUnconfirmed)) return tellDoubt();
      if (wasUnconfirmed) return tellRead(now);
      if (!isSaved && reply.kind === "refused") tellClosed(formName, reply);
      seen.current = now;
    },
    /** What the form reads after a late answer, unless the author knows. */
    late: (now: WhoCanOpen | null) => {
      if (now ? !isSeen(now) : seen.current !== null) tellRead(now);
    },
    /** The dialog closed while a choice was in doubt. */
    closed: async () => {
      const now = await access.read();
      if (!now || !isSeen(now)) tellRead(now);
      else if (hasUnanswered()) tellDoubt();
    },
  };
}
