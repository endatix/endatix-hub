import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { DraftPorts, DraftQueue, DraftStatus } from "./draft-queue";

const NOT_KEPT = "Not kept on this device.";

/** The canvas could not load a draft from the server, and still shows the one before it. */
export class NotShownError extends Error {
  constructor(cause: unknown) {
    super("The saved draft could not be shown here. Reload the page.", {
      cause,
    });
  }
}

/** The state the save loop, the discard flow and the published-head refresh share. */
export class DraftCore {
  status: DraftStatus = "saved";
  /** The server draft the author must review before editing again. */
  remote?: FormDraft;
  closed = false;
  editRevision = 0;
  editLifetime = new AbortController();
  /** A canvas edit arrived while editing was paused, so the canvas is ahead of the queue. */
  droppedEdits = false;
  /** The survey of the last such edit: what is on screen. */
  refusedEdit?: string;
  /** The last edit that may be sent; later ones wait for the publication to start. */
  heldAfter = Infinity;
  private writes: Promise<void> = Promise.resolve();
  /** The last device write failed: edits still go to the server, but a reload would lose them. */
  private unkept = false;
  /** The status and message last asked for, before `qualified` adjusted them. */
  private asked: [DraftStatus, string?] = ["saved"];

  constructor(
    public queue: DraftQueue,
    readonly ports: DraftPorts,
  ) {}

  /** Why no save can succeed until the author acts. */
  get refusal() {
    const { status, queue } = this;
    if (status === "error") return queue.rejection;
    return status === "outdated" || status === "tooLarge"
      ? this.asked[1]
      : undefined;
  }
  get localDocument() {
    return this.queue.edits.at(-1)?.jsonData ?? this.queue.base.jsonData;
  }
  get hasLocalWork() {
    return this.queue.edits.length > 0 || this.queue.rawText !== undefined;
  }
  get hasHeldEdits() {
    return this.queue.edits.some(({ saveNo }) => saveNo > this.heldAfter);
  }
  get isSaved() {
    return this.status === "saved" && !this.hasLocalWork;
  }
  get editingPaused() {
    return this.closed || !!this.remote;
  }
  /** Settles, never rejects, once every queued device write has run. */
  get stored() {
    return this.writes.catch(() => {});
  }

  show(status: DraftStatus, message?: string) {
    const isChoice = status === "conflict" || status === "recovery";
    if (this.remote && !isChoice) return;
    if (this.status === "outdated" && status !== "outdated" && !isChoice)
      return;
    this.asked = [status, message];
    [status, message] = this.qualified(status, message);
    this.status = status;
    if (this.closed) return;
    const head = this.remote ?? this.queue.base;
    this.ports.change({
      status,
      message,
      head,
      count: this.queue.edits.length,
      isHeld: this.hasHeldEdits,
    });
  }

  /** An invalid JSON buffer is not saved, and nor is work this device could not keep. */
  private qualified(
    status: DraftStatus,
    message?: string,
  ): [DraftStatus, string?] {
    if (status === "saved" && this.queue.rawText !== undefined)
      return ["invalid", message];
    if (this.unkept && (status === "saved" || status === "saving"))
      return ["unkept", NOT_KEPT];
    return [status, message];
  }

  /** Shows the last status again, with its message, for the current queue and device state. */
  reshow() {
    this.show(...this.asked);
  }

  persist(snapshot = this.queue) {
    return this.store(() => this.write(snapshot));
  }

  /** Writes the queue now; only for a step that already runs inside `store`. */
  async write(snapshot: DraftQueue) {
    let kept = false;
    try {
      await this.ports.persist(snapshot);
      kept = true;
    } finally {
      this.markKept(kept);
    }
  }

  /** Stores the queue without blocking a save: the server is the source of truth, the device is recovery. */
  keep(snapshot = this.queue) {
    return this.persist(snapshot).catch(() => {});
  }

  private markKept(kept: boolean) {
    if (this.unkept !== kept) return;
    this.unkept = !kept;
    this.reshow();
  }

  /** Runs device writes one after another; a failed one is shown and does not block the next. */
  store<T>(write: () => Promise<T>) {
    const result = this.writes.catch(() => {}).then(write);
    this.writes = result.then(() => {});
    void this.writes.catch((error) => {
      // A queue write that failed is shown as "unkept" by its caller.
      if (this.unkept) return;
      this.show(
        this.remote ? this.status : "error",
        error instanceof NotShownError
          ? error.message
          : "Could not keep changes on this device.",
      );
    });
    return result;
  }

  /**
   * Takes over a queue whose survey the canvas must load. When it cannot, the old queue stays: on its
   * old version, the server refuses to save what is still on screen.
   */
  install(next: DraftQueue, load: () => void) {
    const previous = this.queue;
    this.queue = next;
    try {
      load();
    } catch (error) {
      this.queue = previous;
      throw new NotShownError(error);
    }
  }

  /** Pending assistant proposals were made for a document the author must now review. */
  cancelProposals() {
    this.editLifetime.abort();
    this.editRevision++;
  }

  publicationConflict(head: FormDraft, message?: string) {
    this.cancelProposals();
    this.remote = head;
    this.show("conflict", message);
  }
}
