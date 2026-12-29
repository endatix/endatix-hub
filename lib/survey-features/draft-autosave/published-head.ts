import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { DraftCore } from "./draft-core";
import type { DraftQueue } from "./draft-queue";

/** The live version by the token that identifies it, and the number that authors see. */
export const liveVersionOf = ({
  liveTargetToken,
  activeNumber,
}: FormDraft) => ({
  liveTargetToken,
  activeNumber,
});

function isOlderHead(queue: DraftQueue, head: FormDraft) {
  const version = BigInt(head.version);
  return (
    version < BigInt(queue.base.version) ||
    version < BigInt(queue.observedVersion ?? "0")
  );
}

/** The same head, live badge included: refreshing with it changes nothing. */
function sameHead(left: FormDraft, right: FormDraft) {
  return (
    sameObservation(left, right) &&
    left.liveTargetToken === right.liveTargetToken &&
    left.activeNumber === right.activeNumber &&
    left.hasUnpublishedChanges === right.hasUnpublishedChanges
  );
}

function unchanged(previous: DraftQueue, next: DraftQueue) {
  const seen = previous.observedVersion ?? previous.base.version;
  return next.observedVersion === seen && sameHead(next.base, previous.base);
}

/**
 * The base after a save is acknowledged. A refresh that read a newer publication meanwhile keeps
 * its live badge; the acknowledged version stays the next write's precondition.
 */
export function acknowledgedBase(
  queue: DraftQueue,
  head: FormDraft,
): FormDraft {
  if (BigInt(head.version) >= BigInt(queue.observedVersion ?? "0")) return head;
  const { hasUnpublishedChanges } = queue.base;
  return { ...head, ...liveVersionOf(queue.base), hasUnpublishedChanges };
}

// Pending edits keep their base; only the live badge moves.
function publishedQueue(
  previous: DraftQueue,
  head: FormDraft,
  pending: boolean,
): DraftQueue {
  const preserve = pending && !sameObservation(previous.base, head);
  const base = preserve
    ? {
        ...previous.base,
        ...liveVersionOf(head),
        hasUnpublishedChanges: true,
      }
    : head;
  return { ...previous, base, observedVersion: head.version };
}

/** Stores the head; true when an edit arrived meanwhile and the refresh must run again. */
async function storePublishedHead(core: DraftCore, head: FormDraft) {
  const previous = core.queue;
  const pending = core.hasLocalWork;
  const next = publishedQueue(previous, head, pending);
  if (unchanged(previous, next)) return false;
  // The server has the head: a device that cannot store it must not hold it back.
  await core.write(next).catch(() => {});
  if (core.closed || core.remote) return false;
  if (core.queue !== previous) return true;
  core.install(next, () => {
    // The server can store the same survey as other text; reloading it would drop the undo history.
    if (!pending && head.contentHash !== previous.base.contentHash)
      core.ports.load(head.jsonData, "refresh");
  });
  if (!pending && core.status === "error") core.show("saved");
  else core.reshow();
  return false;
}

/** Adopts a newer server head read after a publication, unless `blocked` says the editor must not move. */
export async function refreshPublishedHead(
  core: DraftCore,
  blocked: () => boolean,
  head: FormDraft,
): Promise<void> {
  const again = await core.store(async () => {
    if (blocked() || isOlderHead(core.queue, head)) return false;
    return storePublishedHead(core, head);
  });
  if (again) await refreshPublishedHead(core, blocked, head);
}
