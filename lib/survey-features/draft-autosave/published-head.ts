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
  await core.ports.persist(next);
  if (core.closed || core.remote) return false;
  if (core.queue !== previous) return true;
  core.queue = next;
  if (!pending && head.jsonData !== previous.base.jsonData)
    core.ports.load(head.jsonData, "refresh");
  core.show(!pending && core.status === "error" ? "saved" : core.status);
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
