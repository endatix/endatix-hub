import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { DraftPorts, DraftQueue, DraftStatus } from "./draft-queue";

/** The state the save loop, the discard flow and the published-head refresh share. */
export class DraftCore {
  status: DraftStatus = "saved";
  /** The server draft the author must review before editing again. */
  remote?: FormDraft;
  closed = false;
  editRevision = 0;
  editLifetime = new AbortController();
  private writes: Promise<void> = Promise.resolve();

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
    if (status === "saved" && this.queue.rawText !== undefined)
      status = "invalid";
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

  persist(snapshot = this.queue) {
    return this.store(() => this.ports.persist(snapshot));
  }

  /** Runs device writes one after another; a failed one is shown and does not block the next. */
  store<T>(write: () => Promise<T>) {
    const result = this.writes.catch(() => {}).then(write);
    this.writes = result.then(() => {});
    void this.writes.catch(() =>
      this.show(
        this.remote ? this.status : "error",
        "Could not keep changes on this device.",
      ),
    );
    return result;
  }

  publicationConflict(head: FormDraft, message?: string) {
    this.editLifetime.abort();
    this.editRevision++;
    this.remote = head;
    this.show("conflict", message);
  }
}
