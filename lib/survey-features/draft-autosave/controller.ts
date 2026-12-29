import { canonicalSurvey } from "@endatix/survey-journal/hash";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import {
  hasBaseline,
  sameObservation,
} from "@/lib/endatix-api/forms/draft-observation";
import { DraftCore, NotShownError } from "./draft-core";
import { DraftDiscard, type DiscardRequest } from "./draft-discard";
import {
  emptyQueue,
  restartQueue,
  type DiscardResult,
  type DraftPorts,
  type DraftQueue,
} from "./draft-queue";
import type { LocalEdit } from "./journal-batch";
import { refreshPublishedHead } from "./published-head";
import { queueEdit, resolvedQueue, unseenRecords } from "./queue-edit";
import { sameSurvey } from "./same-survey";
import { SaveLoop } from "./save-loop";

export type {
  DiscardResult,
  DraftPorts,
  DraftQueue,
  DraftStatus,
  DraftView,
  DraftWrite,
  WriteResult,
} from "./draft-queue";
export type { ReloadResult } from "./draft-discard";

const SAVE_DELAY_MS = 1500;

/** The author keeps the local version, and the canvas already shows it. */
type Kept = { keepLocal: boolean; keepCanvas: boolean };

/**
 * Keeps a designer's edits on this device and saves them to the draft in order.
 * Nothing is lost on a failed save: a conflict or an unreplayable journal waits for the author.
 */
export class DraftAutosave {
  private readonly core: DraftCore;
  private readonly loop: SaveLoop;
  private readonly discards: DraftDiscard;
  private timer?: ReturnType<typeof setTimeout>;
  private resolving = false;

  constructor(queue: DraftQueue, ports: DraftPorts) {
    this.core = new DraftCore(queue, ports);
    this.loop = new SaveLoop(this.core, () => this.paused());
    this.discards = new DraftDiscard(this.core, {
      saving: () => this.loop.busy,
      paused: () => this.paused(),
      flush: () => this.flush(),
    });
  }

  static empty(base: FormDraft): DraftQueue {
    return emptyQueue(base);
  }

  get localDocument() {
    return this.core.localDocument;
  }
  /** What the author last saw on the canvas: also a change that came while editing was paused, and is not queued. */
  get onScreen() {
    return this.core.refusedEdit ?? this.core.localDocument;
  }
  /** Whether the draft lacks something of the author's: queued, or only on the canvas since editing paused. */
  get hasUnsavedWork() {
    const { hasLocalWork, refusedEdit, localDocument } = this.core;
    if (hasLocalWork || refusedEdit === undefined) return hasLocalWork;
    // The canvas also hands over what is saved already, such as after an undo.
    return !sameSurvey(refusedEdit, localDocument);
  }
  get isSaved() {
    return this.core.isSaved;
  }
  /** The `startSeq` for a journal capture attached to this queue. */
  get lastSeq() {
    return this.core.queue.lastSeq;
  }
  get hasLocalWork() {
    return this.core.hasLocalWork;
  }
  get rawText() {
    return this.core.queue.rawText;
  }
  get editingPaused() {
    return this.core.editingPaused;
  }
  get editSignal() {
    return this.core.editLifetime.signal;
  }
  get revision() {
    return this.core.editRevision;
  }
  /** When the author made what is on screen; unknown once another draft took its place. */
  get editedAt() {
    const { edited, refusedEdit, localDocument } = this.core;
    // As text: this is read while rendering, and a survey can be many megabytes.
    return edited?.survey === (refusedEdit ?? localDocument)
      ? edited?.at
      : undefined;
  }
  get savedHead() {
    return this.core.queue.base;
  }
  get needsSignIn() {
    return this.core.status === "auth";
  }
  get refusal() {
    return this.core.refusal;
  }
  get needsDiscardReload() {
    return this.discards.unreadableWinner;
  }
  get serverMoved() {
    const { remote, queue } = this.core;
    if (!remote) return false;
    if (remote.contentHash !== queue.base.contentHash) return true;
    return queue.base.version === "0" && !sameObservation(queue.base, remote);
  }

  open(server: FormDraft) {
    const { core } = this;
    if (!core.hasLocalWork) {
      core.queue = restartQueue(core.queue, server);
      if (this.leaveConflict()) core.ports.load(core.localDocument);
      core.show(core.ports.online() ? "saved" : "offline");
    } else if (this.needsRecovery(server)) {
      core.remote = server;
      core.show("recovery");
    } else {
      this.leaveConflict();
      core.ports.load(core.localDocument);
      core.show("saving");
      void this.flush();
    }
  }

  recordJsonInput(raw: string, valid?: string) {
    const { core } = this;
    if (this.refused()) return;
    core.editRevision++;
    core.queue = {
      ...core.queue,
      rawText: valid === undefined ? raw : undefined,
    };
    if (valid !== undefined) this.edit(valid);
    if (["saved", "invalid"].includes(core.status)) core.show("saved");
    void core.keep();
  }

  applyProposal(
    original: string | undefined,
    proposal: string,
    revision = this.revision,
  ) {
    const { core } = this;
    const current =
      revision === core.editRevision && original === core.localDocument;
    if (core.editingPaused || core.queue.rawText !== undefined || !current)
      return false;
    this.edit(proposal);
    return true;
  }

  /** `at`: when it was made, for one that comes back from the device. */
  edit(jsonData: string, records: LocalEdit["records"] = [], at = Date.now()) {
    const { core } = this;
    if (this.refused()) {
      core.refusedEdit = jsonData;
      core.edited = { at, survey: jsonData };
      return;
    }
    const unseen = unseenRecords(records, core.queue.lastSeq);
    if (!unseen.length && jsonData === core.localDocument) return;
    core.editRevision++;
    core.edited = { at, survey: jsonData };
    core.queue = queueEdit(core.queue, jsonData, unseen);
    const kept = core.keep();
    if (this.paused()) core.reshow();
    else core.show("saving");
    const offline = () => !core.ports.online() && !this.paused();
    void kept.then(() => offline() && core.show("offline"));
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  flush(): Promise<void> {
    if (this.core.editingPaused) return this.loop.pending;
    if (this.discards.holdsSaves()) return Promise.resolve();
    clearTimeout(this.timer);
    return this.loop.start();
  }

  /** Saves every edit made until now; `false` when one of them was not saved. Later edits do not count. */
  async saveSoFar(): Promise<boolean> {
    const through = this.core.queue.next - 1;
    await this.flush();
    const { editingPaused, queue } = this.core;
    if (editingPaused || queue.rawText !== undefined) return false;
    return queue.edits.every((edit) => edit.saveNo > through);
  }

  /** Edits made from now on are not sent before `release`: what Publish saves is what the author confirmed. */
  hold() {
    this.core.heldAfter = this.core.queue.next - 1;
  }

  release() {
    const { core } = this;
    const hadHeldEdits = core.hasHeldEdits;
    core.heldAfter = Infinity;
    // A refused save is not sent again by itself.
    if (!hadHeldEdits) return;
    core.reshow();
    void this.flush();
  }

  discard(observed: FormDraft, send: DiscardRequest): Promise<DiscardResult> {
    return this.discards.discard(observed, send);
  }

  /** Settles, never rejects, once no discard runs and the save it held back was tried. */
  async whenDiscarded() {
    const { running } = this.discards;
    if (!running) return;
    await running.catch(() => {});
    await this.flush();
  }

  reloadAfterDiscard(reload: () => void, options?: { anyway?: boolean }) {
    return this.discards.reloadAfterDiscard(reload, options);
  }

  /** Something else found out that this page is too old for the server: nothing is sent from now on. */
  outdate(message: string) {
    this.core.show("outdated", message);
  }

  publicationConflict(head: FormDraft, message?: string) {
    this.core.publicationConflict(head, message);
  }

  /** `false` when the canvas could not show it; the status then says so. */
  async refreshPublishedHead(head: FormDraft): Promise<boolean> {
    const blocked = () =>
      this.core.editingPaused ||
      this.core.heldAfter !== Infinity ||
      !!this.discards.running ||
      this.discards.unreadableWinner;
    try {
      await refreshPublishedHead(this.core, blocked, head);
      return true;
    } catch (error) {
      if (error instanceof NotShownError) return false;
      throw error;
    }
  }

  reviewHead(reviewed: FormDraft, fresh: FormDraft) {
    const { core } = this;
    if (core.closed || core.remote !== reviewed) return false;
    if (sameObservation(reviewed, fresh)) return true;
    core.remote = fresh;
    core.show(
      core.status,
      "Someone saved again. Review the newer server version before choosing.",
    );
    return false;
  }

  async resolveReviewed(
    keepLocal: boolean,
    reviewed: FormDraft,
    fresh: FormDraft,
  ) {
    if (this.reviewHead(reviewed, fresh)) await this.resolve(keepLocal);
  }

  async resolve(keepLocal: boolean) {
    const { core } = this;
    const remote = core.remote;
    const keepCanvas = keepLocal && this.queueMine();
    await this.loop.pending;
    if (core.remote !== remote || core.closed || !remote) return;
    if (this.resolving || !hasBaseline(remote)) return;
    this.resolving = true;
    try {
      await this.adopt(resolvedQueue(core.queue, remote, keepLocal), {
        keepLocal,
        keepCanvas,
      });
    } finally {
      this.resolving = false;
    }
  }

  /** Makes sure "mine" has something to save, and that the canvas shows it; `false` otherwise. */
  private queueMine(): boolean {
    const { core } = this;
    if (core.status !== "conflict" && core.status !== "recovery") return false;
    // A refused publish finds everything saved: "mine" is then the survey as it was last saved.
    if (!core.hasLocalWork)
      core.queue = queueEdit(core.queue, core.localDocument, []);
    return core.queue.edits.length > 0;
  }

  /** Tells the view the state again, for a designer that takes this autosave over. */
  reshow() {
    this.core.reshow();
  }

  async resume() {
    if (this.core.remote || this.discards.unreadableWinner) return;
    if (this.core.status === "auth" || this.core.status === "error")
      this.core.show("saving");
    await this.flush();
  }

  /** Waits for the save, the discard and every device write; a failed discard is rethrown after. */
  async close() {
    this.core.closed = true;
    this.core.editLifetime.abort();
    clearTimeout(this.timer);
    const discarding = this.discards.running ?? Promise.resolve();
    const running = [this.loop.pending, discarding];
    const settled = await Promise.allSettled(running);
    await this.core.stored;
    for (const result of settled)
      if (result.status === "rejected") throw result.reason;
  }

  /** Leaves a parked conflict; true when the canvas took edits meanwhile and must be reloaded. */
  private leaveConflict() {
    const { core } = this;
    const dropped = core.droppedEdits;
    core.remote = undefined;
    core.droppedEdits = false;
    core.refusedEdit = undefined;
    if (core.editLifetime.signal.aborted && !core.closed)
      core.editLifetime = new AbortController();
    return dropped;
  }

  /** A canvas edit while paused is not queued; it waits in `refusedEdit` for the author to keep it. */
  private refused() {
    const { core } = this;
    if (!core.editingPaused) return false;
    core.droppedEdits ||= !core.closed;
    return true;
  }

  private needsRecovery(server: FormDraft) {
    const { queue, localDocument } = this.core;
    if (queue.recovery || queue.rawText !== undefined || queue.request)
      return true;
    const sameLocal =
      canonicalSurvey(localDocument) === canonicalSurvey(server.jsonData);
    return (
      (queue.edits.length > 0 && !sameLocal) ||
      !sameObservation(queue.base, server)
    );
  }

  /**
   * A failed device write does not hold the choice back: the editor carries on in memory, shown as not kept.
   * An edit or a newer conflict during the write wins, and the device gets the queue in memory back.
   */
  private async adopt(next: DraftQueue, { keepLocal, keepCanvas }: Kept) {
    const { core } = this;
    const { editRevision: revision, remote } = core;
    await core.keep(next);
    if (core.closed) return;
    if (revision !== core.editRevision || remote !== core.remote) {
      await core.keep();
      return;
    }
    // "Mine" is what is on screen, also when it got there after the pause began.
    const onScreen = keepLocal ? core.refusedEdit : undefined;
    const { droppedEdits, refusedEdit, status } = core;
    try {
      core.install(next, () => {
        const dropped = this.leaveConflict();
        if (onScreen !== undefined) this.edit(onScreen);
        else if (!keepCanvas || dropped) core.ports.load(core.localDocument);
      });
    } catch (error) {
      if (!remote || !(error instanceof NotShownError)) throw error;
      // The author has to choose again, about the same two surveys.
      core.publicationConflict(remote);
      core.show(status, error.message);
      Object.assign(core, { droppedEdits, refusedEdit });
      await core.keep();
      return;
    }
    core.show("saving");
    await this.flush();
  }

  private paused() {
    return (
      this.core.editingPaused ||
      this.discards.unreadableWinner ||
      this.core.status === "auth" ||
      this.core.status === "outdated"
    );
  }
}
