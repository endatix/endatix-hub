import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { DraftPorts, DraftQueue, DraftStatus } from "./draft-queue";

const NOT_KEPT = "Not kept on this device.";

/** The state the save loop, the discard flow and the published-head refresh share. */
export class DraftCore {
  status: DraftStatus = "saved";
  /** The server draft the author must review before editing again. */
  remote?: FormDraft;
  closed = false;
  editRevision = 0;
  editLifetime = new AbortController();
  private writes: Promise<void> = Promise.resolve();
  /** The last device write failed: edits still go to the server, but a reload would lose them. */
  private unkept = false;

  constructor(
    public queue: DraftQueue,
    readonly ports: DraftPorts,
  ) {}

  get localDocument() {
    return this.queue.edits.at(-1)?.jsonData ?? this.queue.base.jsonData;
  }
  get hasLocalWork() {
    return this.queue.edits.length > 0 || this.queue.rawText !== undefined;
  }
  get isSaved() {
    return this.status === "saved" && !this.hasLocalWork;
  }
  get editingPaused() {
    return this.closed || !!this.remote;
  }
  /** Settles once every queued device write has run. */
  get stored() {
    return this.writes;
  }

  show(status: DraftStatus, message?: string) {
    if (this.remote && status !== "conflict" && status !== "recovery") return;
    [status, message] = this.qualified(status, message);
    this.status = status;
    if (this.closed) return;
    const head = this.remote ?? this.queue.base;
    this.ports.change({
      status,
      message,
      head,
      count: this.queue.edits.length,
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

  persist(snapshot = this.queue) {
    return this.store(async () => {
      try {
        await this.ports.persist(snapshot);
        this.unkept = false;
      } catch (error) {
        this.unkept = true;
        throw error;
      }
    });
  }

  /** Stores the queue without blocking a save: the server is the source of truth, the device is recovery. */
  keep(snapshot = this.queue) {
    return this.persist(snapshot).catch(() => this.show(this.status));
  }

  /** Runs device writes one after another; a failed one is shown and does not block the next. */
  store<T>(write: () => Promise<T>) {
    const result = this.writes.catch(() => {}).then(write);
    this.writes = result.then(() => {});
    void this.writes.catch(() => {
      // A queue write that failed is shown as "unkept" by its caller.
      if (this.unkept) return;
      this.show(
        this.remote ? this.status : "error",
        "Could not keep changes on this device.",
      );
    });
    return result;
  }

  publicationConflict(head: FormDraft, message?: string) {
    this.editLifetime.abort();
    this.editRevision++;
    this.remote = head;
    this.show("conflict", message);
  }
}
