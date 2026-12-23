import { JournalOp } from "survey-creator-core/collaboration";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import {
  hasBaseline,
  sameObservation,
} from "@/lib/endatix-api/forms/draft-observation";
import type { DraftCore } from "./draft-core";
import {
  unreachable,
  type DraftQueue,
  type DraftWrite,
  type WriteResult,
} from "./draft-queue";
import { journalBatch, SaveFailure, type LocalEdit } from "./journal-batch";
import { acknowledgedBase } from "./published-head";

/** Drops the request; a dropped correction goes back through `correctRejected` against the new base. */
function withoutRequest(queue: DraftQueue): DraftQueue {
  const corrected = queue.replacementThrough !== undefined;
  return {
    ...queue,
    request: undefined,
    replacementThrough: undefined,
    rejected: corrected || queue.rejected,
  };
}

/**
 * The most a save may send. Next refuses a server action over `bodySizeLimit` (20 MB, next.config.ts)
 * with an error that looks like any other, so a larger save must not be sent at all.
 */
const MAX_SAVE_BYTES = 20_000_000;
/** A journal also carries a copy of the survey for every snapshot the API wants on the way. */
const MAX_JOURNAL_BYTES = 15_000_000;

const TOO_LARGE =
  "This form is too large to save. Remove a large image or some questions";

/** Whether the request stays within the bytes. A survey is large text: it is only encoded when that can matter. */
function fits(request: DraftWrite, bytes: number) {
  const { records = [], snapshots = [] } = request.batch ?? {};
  const surveys = [request, ...snapshots].map(({ jsonData }) => jsonData);
  const text = [JSON.stringify(records), ...surveys].join("").length;
  // In the request a character of these takes three bytes at most, and the rest is a few short fields.
  if (3 * text + 1000 <= bytes) return true;
  const encoded = new TextEncoder().encode(JSON.stringify(request));
  return encoded.byteLength <= bytes;
}

/** The API refuses a journal with more records (`MAX_RECORDS` of its append endpoint). */
const MAX_RECORDS = 1000;

/** A record that is a whole survey itself would send the survey twice, and makes the records before it moot. */
function isSavedWhole({ records }: LocalEdit) {
  return (
    !records.length ||
    records.length > MAX_RECORDS ||
    records.some((record) => record.op === JournalOp.FullSnapshot)
  );
}

/** Sends sealed edits in order, one request at a time, and keeps each until the server answers. */
export class SaveLoop {
  private sending?: Promise<void>;
  /** An equal-hash 412 moves the base once per drain; a second one is a conflict. */
  private rebased = false;
  /** The last edit that may be sent; later ones wait for `release`. */
  private heldAfter = Infinity;
  private readonly waiting = new Set<() => void>();

  constructor(
    private readonly core: DraftCore,
    private readonly paused: () => boolean,
  ) {}

  get busy() {
    return !!this.sending;
  }
  get pending() {
    return this.sending ?? Promise.resolve();
  }

  get isHeld() {
    return this.heldAfter !== Infinity;
  }

  /** Resolves at once when nothing is held. */
  whenReleased() {
    if (!this.isHeld) return Promise.resolve();
    return new Promise<void>((resolve) => this.waiting.add(resolve));
  }

  /** Sends no edit made from now on until `release`. */
  hold() {
    this.heldAfter = this.core.queue.next - 1;
  }
  /** `true` when an edit was held back, so that it can be sent now. */
  release() {
    const heldBack = this.core.queue.edits.some(
      ({ saveNo }) => saveNo > this.heldAfter,
    );
    this.heldAfter = Infinity;
    this.waiting.forEach((resolve) => resolve());
    this.waiting.clear();
    return heldBack;
  }

  /** Seals every queued edit and drains them, joining a drain already running. */
  start(): Promise<void> {
    const { core } = this;
    const sealed = Math.min(core.queue.next - 1, this.heldAfter);
    core.queue = { ...core.queue, sealed };
    if (this.sending) return this.sending;
    this.rebased = false;
    this.sending = this.drain()
      .catch(() =>
        core.show(
          "error",
          "Draft could not be saved. Retry to keep your changes.",
        ),
      )
      .finally(() => {
        this.sending = undefined;
      });
    return this.sending;
  }

  private async drain() {
    const { core } = this;
    while (!core.editingPaused && core.queue.edits.length > 0) {
      const edit = core.queue.edits[0];
      if (edit.saveNo > core.queue.sealed) return;
      await core.keep();
      if (!core.ports.online()) return core.show("offline");
      if (this.paused()) return;
      if (!(await this.sendFirst(edit))) return;
    }
    await this.settle();
    // An edit sealed while the empty queue was being stored joined this drain: send it too.
    if (this.sealedWaiting()) await this.drain();
  }

  private sealedWaiting() {
    const { editingPaused, queue } = this.core;
    return (
      !editingPaused &&
      queue.edits.length > 0 &&
      queue.edits[0].saveNo <= queue.sealed
    );
  }

  /** Shows saved once the queue is empty and stored, unless a conflict or recovery holds it. */
  private async settle() {
    const { core } = this;
    if (core.remote || core.queue.edits.length) return;
    await core.keep();
    if (!core.queue.edits.length)
      core.show(core.ports.online() ? "saved" : "offline");
  }

  private async prepare(edit: LocalEdit): Promise<DraftWrite> {
    const { base } = this.core.queue;
    const { version, baselineToken } = base;
    const whole = { version, baselineToken, jsonData: edit.jsonData };
    if (isSavedWhole(edit)) return whole;
    const batch = await journalBatch(this.core.ports.sessionId, edit, base);
    const journal = { ...whole, batch };
    return fits(journal, MAX_JOURNAL_BYTES) ? journal : whole;
  }

  private async sendFirst(edit: LocalEdit) {
    const retry = !!this.core.queue.request;
    if (!hasBaseline(this.core.queue.base)) {
      await this.requireRecovery();
      return false;
    }
    if (this.core.queue.rejected) return this.correctRejected();
    const request = await this.nextRequest(edit);
    if (!request || this.core.editingPaused) return false;
    this.core.queue = { ...this.core.queue, request };
    return this.sendQueued(request, retry);
  }

  /** The request to send; undefined once a failure or a recovery has been shown. */
  private async nextRequest(edit: LocalEdit): Promise<DraftWrite | undefined> {
    let request: DraftWrite;
    try {
      request = this.core.queue.request ?? (await this.prepare(edit));
    } catch (error) {
      if (error instanceof SaveFailure) this.failSave(error.message);
      else await this.requireRecovery();
      return undefined;
    }
    if (sameObservation(request, this.core.queue.base)) return request;
    await this.requireRecovery();
    return undefined;
  }

  private async correctRejected() {
    const { queue } = this.core;
    const last = queue.edits.findLast(
      ({ saveNo }) => saveNo <= this.heldAfter,
    )!;
    if (last.jsonData === queue.request?.jsonData) {
      this.core.show("error", "Correct the rejected document before retrying.");
      return false;
    }
    const { version, baselineToken } = queue.base;
    const request = { version, baselineToken, jsonData: last.jsonData };
    const sealed = Math.max(queue.sealed, last.saveNo);
    this.core.queue = {
      ...queue,
      rejected: false,
      request,
      replacementThrough: last.saveNo,
      sealed,
    };
    return this.sendQueued(request, false);
  }

  private async sendQueued(request: DraftWrite, retry: boolean) {
    await this.core.keep();
    if (this.core.editingPaused) return false;
    // A journal was measured when it was made, against a lower limit.
    if (!request.batch && !fits(request, MAX_SAVE_BYTES))
      return this.refuseLarge();
    const result = await this.core.ports.send(request).catch(unreachable);
    return this.core.remote ? false : this.applyResult(result, retry);
  }

  /** The next save sends the survey as it is then, not this one again. */
  private async refuseLarge() {
    const queue = withoutRequest(this.core.queue);
    this.core.queue = { ...queue, rejected: true };
    await this.core.keep();
    this.core.show("tooLarge", TOO_LARGE);
    return false;
  }

  private failSave(message: string) {
    this.core.show("error", message);
  }

  private async requireRecovery() {
    const { core } = this;
    if (core.editingPaused) return;
    core.cancelProposals();
    core.remote = core.queue.base;
    core.queue = { ...core.queue, recovery: true };
    await core.keep();
    core.show(
      "recovery",
      "The changes could not be replayed. Your local copy is available.",
    );
  }

  private async acknowledge(head: FormDraft) {
    const { queue } = this.core;
    const through = queue.replacementThrough ?? queue.edits[0].saveNo;
    const edits = queue.edits.filter((edit) => edit.saveNo > through);
    this.core.queue = {
      ...queue,
      request: undefined,
      replacementThrough: undefined,
      base: acknowledgedBase(queue, head),
      edits,
    };
    await this.core.keep();
    return true;
  }

  private async applyResult(result: WriteResult, retry: boolean) {
    if (result.kind === "saved") return this.acknowledge(result.head);
    if (result.kind === "stale") return this.reconcile(result, retry);
    if (result.kind === "rejected") {
      this.core.queue = { ...this.core.queue, rejected: true };
      await this.core.keep();
      this.failSave(result.message);
      return false;
    }
    if (result.kind === "auth" && !retry) {
      this.core.queue = withoutRequest(this.core.queue);
      await this.core.keep();
    }
    this.core.show(result.kind, result.message);
    return false;
  }

  private async reconcile(
    result: Extract<WriteResult, { kind: "stale" }>,
    retry: boolean,
  ) {
    const { queue } = this.core;
    const sameBase = result.head.contentHash === queue.base.contentHash;
    const movedOnly =
      sameBase && queue.base.version !== "0" && !result.acknowledged;
    if (movedOnly && !retry && !this.rebased) {
      this.rebased = true;
      this.core.queue = { ...withoutRequest(queue), base: result.head };
      await this.core.keep();
      return true;
    }
    this.core.publicationConflict(result.head);
    return false;
  }
}
