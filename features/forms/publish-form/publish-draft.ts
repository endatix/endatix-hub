import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  AcknowledgedFindingProof,
  FormPublication,
} from "@/lib/endatix-api/forms/publication-types";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import {
  readPublicationAction,
  startPublicationAction,
  type StartReply,
} from "./publication.action";

const POLL_MS = 2000;
const MAX_STARTS = 5;
const MAX_UNKNOWN_READS = 30;

const NOT_STARTED =
  "Could not confirm that publishing started. Try again: publishing the same draft twice is safe.";
const MAY_FINISH =
  "Publishing may still finish: reopen the designer to see whether the draft is live.";
const NOT_CONFIRMED = `Lost contact while publishing. ${MAY_FINISH}`;

export type PublishRequest = {
  formId: string;
  draft: DraftObservation;
  /** The warnings the author accepted. */
  proofs: AcknowledgedFindingProof[];
  signal: AbortSignal;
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
  | { kind: "ended"; run: FormPublication }
  | { kind: "stale"; head: FormDraft }
  /** It may be running or done: nothing says it failed. */
  | Unconfirmed
  | Unfinished<"failed">;

const MAYBE_RUNNING: Unconfirmed = {
  kind: "unconfirmed",
  message: `${HUB_UPDATED} ${MAY_FINISH}`,
  isHubUpdated: true,
};

function pause(ms: number, signal: AbortSignal) {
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

const LOST: StartReply = { kind: "retry" };
const NOT_PUBLISHED: Unfinished<"failed"> = {
  kind: "failed",
  message: HUB_UPDATED,
  isHubUpdated: true,
};

async function start(
  request: PublishRequest,
): Promise<
  Exclude<StartReply, { kind: "retry" }> | Unconfirmed | Unfinished<"failed">
> {
  const { formId, proofs, signal } = request;
  // Callers pass a whole draft; its survey must not travel with every start.
  const { version, baselineToken } = request.draft;
  let isReplyLost = false;
  for (let tries = 1; tries <= MAX_STARTS && !signal.aborted; tries++) {
    const reply = await startPublicationAction(
      formId,
      { version, baselineToken },
      proofs,
    ).catch((error) => (isHubUpdated(error) ? NOT_PUBLISHED : LOST));
    isReplyLost ||= reply === LOST;
    // A start whose reply was lost may be running.
    if (reply === NOT_PUBLISHED && isReplyLost) return MAYBE_RUNNING;
    if (reply.kind !== "retry") return reply;
    if (tries < MAX_STARTS)
      await pause((reply.afterSeconds ?? POLL_MS / 1000) * 1000, signal);
  }
  return { kind: "unconfirmed", message: NOT_STARTED };
}

async function follow(
  { formId, signal }: PublishRequest,
  id: string,
): Promise<PublishOutcome> {
  let unknown = 0;
  while (unknown < MAX_UNKNOWN_READS && !signal.aborted) {
    await pause(POLL_MS, signal);
    if (signal.aborted) break;
    const reply = await readPublicationAction(formId, id).catch((error) =>
      isHubUpdated(error) ? MAYBE_RUNNING : ({ kind: "unknown" } as const),
    );
    if (reply.kind === "unconfirmed") return reply;
    if (reply.kind === "failed")
      return { kind: "unconfirmed", message: `${reply.message} ${MAY_FINISH}` };
    if (reply.kind === "run" && reply.run.completedAt)
      return { kind: "ended", run: reply.run };
    unknown = reply.kind === "unknown" ? unknown + 1 : 0;
  }
  return { kind: "unconfirmed", message: NOT_CONFIRMED };
}

/** Publishes one saved draft and follows it until it has ended. The server finishes it without us. */
export async function publishDraft(
  request: PublishRequest,
): Promise<PublishOutcome> {
  const reply = await start(request);
  switch (reply.kind) {
    case "run":
      return follow(request, reply.run.id);
    case "running":
      return follow(request, reply.id);
    default:
      return reply;
  }
}
