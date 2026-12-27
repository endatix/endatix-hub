import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { DraftCore } from "./draft-core";
import type { DraftQueue } from "./draft-queue";

function isOlderHead(queue: DraftQueue, head: FormDraft) {
  const version = BigInt(head.version);
  return (
    version < BigInt(queue.base.version) ||
    version < BigInt(queue.observedVersion ?? "0") ||
    (head.activeNumber ?? 0) < (queue.base.activeNumber ?? 0)
  );
}

/** The same head, live badge included: refreshing with it changes nothing. */
function sameHead(left: FormDraft, right: FormDraft) {
  return (
    sameObservation(left, right) &&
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
  const { activeNumber, hasUnpublishedChanges } = queue.base;
  return { ...head, activeNumber, hasUnpublishedChanges };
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
        activeNumber: head.activeNumber,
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
  await core.write(next);
  if (core.closed || core.remote) return false;
  if (core.queue !== previous) return true;
  core.queue = next;
  // The server can store the same survey as other text; reloading it would drop the undo history.
  if (!pending && head.contentHash !== previous.base.contentHash)
    core.ports.load(head.jsonData, "refresh");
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
