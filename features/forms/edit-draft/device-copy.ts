import { writerHash } from "@endatix/survey-journal/hash";
import {
  sameObservation,
  type DraftObservation,
} from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  DraftQueue,
  DraftWrite,
} from "@/lib/survey-features/draft-autosave/controller";
import {
  openTabCopy,
  type DraftCopy,
  type TabCopy,
} from "@/lib/survey-features/draft-autosave/draft-copies";
import { sameSurvey } from "@/lib/survey-features/draft-autosave/same-survey";
import { inTime } from "@/lib/utils/in-time";

/** The form opens without the device's copy when its storage hangs. */
const OPENED_WITHIN_MS = 5_000;

/** What this designer keeps on the device, and the edits an earlier one left there. */
export type DeviceCopy = {
  tab: TabCopy;
  /** `isMoved`: the draft changed elsewhere since, so the author has to choose. */
  left?: DraftCopy & { editedAt: number; isMoved: boolean };
};

/**
 * Whether the draft may have held the author's unanswered save and lost it again: two writes, each of
 * which raises the version. The first write to a draft at version zero raises it once more.
 */
function mayBeTakenBack(base: DraftObservation, head: DraftObservation) {
  const from = BigInt(base.version) || BigInt(1);
  return BigInt(head.version) - from >= BigInt(2);
}

/** Whether the draft holds something that neither these edits were made on nor their author sent. */
async function isMoved({ base, sentHash }: DraftCopy, head: FormDraft) {
  if (sameObservation(base, head)) return false;
  if (base.contentHash === head.contentHash)
    return !!sentHash && mayBeTakenBack(base, head);
  // The last save arrived, only its answer did not.
  return !sentHash || sentHash !== (await writerHash(head.jsonData));
}

async function open(
  scope: string,
  formName: string,
  head: FormDraft,
): Promise<DeviceCopy> {
  const tab = await openTabCopy(scope, formName);
  const { found } = tab;
  if (!found) return { tab };
  try {
    if (sameSurvey(found.survey, head.jsonData)) {
      tab.survived();
      await tab.clear().catch(() => {});
      return { tab };
    }
    const left = { ...found, isMoved: await isMoved(found, head) };
    return { tab, left };
  } catch (error) {
    await tab.release();
    throw error;
  }
}

/** `undefined` when the device does not answer in time, or cannot: the form then opens without. */
function openInTime(
  scope: string,
  formName: string,
  head: FormDraft,
): Promise<DeviceCopy | undefined> {
  let isLate = false;
  const opening = open(scope, formName, head).then(
    (copy) => {
      if (isLate) void copy.tab.release();
      return copy;
    },
    () => undefined,
  );
  return inTime(opening, OPENED_WITHIN_MS, undefined).finally(() => {
    isLate = true;
  });
}

let earlier: Promise<unknown> = Promise.resolve();

/**
 * Opens the device's copy of a form for a designer that is still there: `edit` gets it, and returns
 * its own cleanup. One after another, so that a designer that closed at once has given the copy back
 * before the next one looks for it.
 */
export function withDeviceCopy(
  [scope, formName, head]: Parameters<typeof openInTime>,
  edit: (copy: DeviceCopy | undefined) => (() => void) | void,
): () => void {
  let isGone = false;
  let close: (() => void) | void;
  const openNext = async () => {
    if (isGone) return;
    const copy = await openInTime(scope, formName, head);
    if (isGone) await copy?.tab.release();
    else close = edit(copy);
  };
  // Also after one that failed: it must not keep every later designer of this page waiting.
  earlier = earlier.then(openNext, openNext);
  return () => {
    isGone = true;
    close?.();
  };
}

/** The fingerprint of a request; a retry sends, and stores, the same one again. */
function sentHashes() {
  let last: { request: DraftWrite; hash: Promise<string> } | undefined;
  return (request: DraftWrite) => {
    if (last?.request !== request) {
      const known = request.batch?.contentHash;
      const hash = known
        ? Promise.resolve(known)
        : writerHash(request.jsonData);
      last = { request, hash };
    }
    return last.hash;
  };
}

type Sent = Pick<DraftCopy, "base" | "sentHash">;

/**
 * The fingerprint to store beside an edit: that of the save whose answer is out. Without one, what a
 * `restored` copy says it sent stays until a new save replaces it or the draft under it changes, so
 * that a later reload can still tell that the draft lost that save again, and asks.
 */
function sentOnBase(restored?: Sent) {
  const hashOf = sentHashes();
  let earlier = restored;
  return async (base: Sent["base"], request?: DraftWrite) => {
    if (request || (earlier && !sameObservation(earlier.base, base)))
      earlier = undefined;
    return request ? hashOf(request) : earlier?.sentHash;
  };
}

/** Stores the last edit of a queue, and removes the copy once the server has it. */
export function persistTo(tab: TabCopy | undefined, restored?: Sent) {
  const sentOn = sentOnBase(restored);
  return async ({ edits, request, base }: DraftQueue): Promise<void> => {
    const edit = edits.at(-1);
    if (!edit) return tab?.clear();
    if (!tab) throw new Error("This designer keeps no copy on the device.");
    const { version, baselineToken, contentHash } = base;
    const made = { version, baselineToken, contentHash };
    return tab.keep({
      survey: edit.jsonData,
      base: made,
      sentHash: await sentOn(made, request),
    });
  };
}
