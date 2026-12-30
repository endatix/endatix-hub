import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  AcknowledgedFindingProof,
  FormPublication,
} from "@/lib/endatix-api/forms/publication-types";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import {
  readPublicationAction,
  startPublicationAction,
  type StartReply,
} from "./publication.action";

export const POLL_MS = 2000;
const MAX_STARTS = 5;
export const MAX_UNKNOWN_READS = 30;

const NOT_STARTED =
  "Could not confirm that publishing started. Try again: publishing the same draft twice is safe.";
const MAY_FINISH =
  "Publishing may still finish: reopen the designer to see whether the draft is live.";
const NOT_CONFIRMED = `Lost contact while publishing. ${MAY_FINISH}`;

export type PublishRequest = {
  /** The designer that publishes. */
  owner: DesignerOwner;
  draft: DraftObservation;
  /** The warnings the author accepted. */
  proofs: AcknowledgedFindingProof[];
  /** What the author wrote about this version. */
  note?: string;
  signal: AbortSignal;
  /** The start was answered, or given up: later saves cannot change what is published. */
  onStarted?: () => void;
  /** How far the publication is, each time that is read. */
  onStatus?: (status: FormPublication["status"]) => void;
};

type Unfinished<TKind> = {
  kind: TKind;
  message: string;
  /** This page is older than the Hub: trying again needs a reload. */
  isHubUpdated?: boolean;
};
type Unconfirmed = Unfinished<"unconfirmed">;

/** `ended` can be another editor's publication: compare the draft it names. */
export type PublishOutcome =
  /** `startedHere`: this start, and no other, made the run, so it carries this note. */
  (
    | { kind: "ended"; run: FormPublication; startedHere?: boolean }
    /** `mayFinish`: an earlier start may be running. */
    | { kind: "stale"; head: FormDraft; mayFinish?: boolean }
    /** It may be running or done: nothing says it failed. */
    | Unconfirmed
    | Unfinished<"failed">
  ) & {
    /** The run was there before this request sent any start. */
    isOthers?: boolean;
  };

export function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const end = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", end);
      resolve();
    };
    const timer = setTimeout(end, ms);
    signal.addEventListener("abort", end);
  });
}

const LOST: StartReply = { kind: "retry", mayHaveStarted: true };
const OUTDATED: Unfinished<"failed"> = {
  kind: "failed",
  message: HUB_UPDATED,
  isHubUpdated: true,
};

type Answered = Exclude<StartReply, { kind: "retry" }>;
/** `isRepeat`: an earlier start may have made this run. */
type Started = Answered & { isRepeat?: boolean };

/** An answer after a start that may be running says nothing about that one. */
function afterLostStart(reply: Answered) {
  if (reply.kind === "failed") return unconfirmed(reply);
  return reply.kind === "stale"
    ? { ...reply, mayFinish: true }
    : { ...reply, isRepeat: true };
}

function unconfirmed(refusal: Unfinished<"failed">): Unconfirmed {
  const message = `${refusal.message} ${MAY_FINISH}`;
  return { ...refusal, kind: "unconfirmed", message };
}

async function start(
  request: PublishRequest,
): Promise<Started | Unconfirmed | Unfinished<"failed">> {
  const { owner, proofs, note, signal } = request;
  // Callers pass a whole draft; its survey must not travel with every start.
  const { version, baselineToken } = request.draft;
  let mayHaveStarted = false;
  for (let tries = 1; tries <= MAX_STARTS && !signal.aborted; tries++) {
    const reply = await startPublicationAction(
      owner,
      { version, baselineToken },
      proofs,
      note,
    ).catch((error) => (isHubUpdated(error) ? OUTDATED : LOST));
    if (reply.kind !== "retry")
      return mayHaveStarted ? afterLostStart(reply) : reply;
    mayHaveStarted ||= !!reply.mayHaveStarted;
    if (tries < MAX_STARTS)
      await pause((reply.afterSeconds ?? POLL_MS / 1000) * 1000, signal);
  }
  return { kind: "unconfirmed", message: NOT_STARTED };
}

type Following = Pick<PublishRequest, "owner" | "signal" | "onStatus">;

/** Follows a publication until it has ended; one that this page did not start, too. */
export async function followPublication(
  { owner, signal, onStatus }: Following,
  id: string,
): Promise<PublishOutcome> {
  let unknown = 0;
  while (unknown < MAX_UNKNOWN_READS && !signal.aborted) {
    await pause(POLL_MS, signal);
    if (signal.aborted) break;
    const reply = await readPublicationAction(owner, id).catch((error) =>
      isHubUpdated(error) ? OUTDATED : ({ kind: "unknown" } as const),
    );
    if (reply.kind === "failed") return unconfirmed(reply);
    if (reply.kind === "run") {
      if (reply.run.completedAt) return { kind: "ended", run: reply.run };
      onStatus?.(reply.run.status);
    }
    unknown = reply.kind === "unknown" ? unknown + 1 : 0;
  }
  return { kind: "unconfirmed", message: NOT_CONFIRMED };
}

/** Publishes one saved draft and follows it until it has ended. The server finishes it without us. */
export async function publishDraft(
  request: PublishRequest,
): Promise<PublishOutcome> {
  const reply = await start(request);
  request.onStarted?.();
  switch (reply.kind) {
    case "run": {
      request.onStatus?.(reply.run.status);
      const outcome = await followPublication(request, reply.run.id);
      return outcome.kind === "ended"
        ? { ...outcome, startedHere: !reply.isRepeat }
        : outcome;
    }
    case "running":
      return {
        ...(await followPublication(request, reply.id)),
        isOthers: !reply.isRepeat,
      };
    default:
      return reply;
  }
}
