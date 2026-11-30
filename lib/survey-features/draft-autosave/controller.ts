import { canonicalSurvey } from "@endatix/survey-journal/hash";
import type {
  DraftJournalBatch,
  FormDraft,
} from "@/lib/endatix-api/forms/types";
import { journalBatch, type LocalEdit } from "./journal-batch";
import { canResumeAt, queueEdit, type DraftQueue } from "./queue-edit";
import { hasBaseline, sameObservation, type DraftObservation } from "@/lib/endatix-api/forms/draft-observation";

export type DraftWrite = DraftObservation & {
  jsonData: string;
  batch?: DraftJournalBatch;
};
export type WriteResult =
  | { kind: "saved"; head: FormDraft }
  | { kind: "stale"; head: FormDraft; acknowledged?: boolean }
  | { kind: "auth" | "offline" | "error" | "modeChanged" | "rejected"; message: string };
export type DiscardResult = Exclude<WriteResult, {kind: "stale"}> | {kind: "stale"; head?: FormDraft};
type DiscardRequest = (proof: DraftObservation) => Promise<DiscardResult>;
export type { DraftQueue } from "./queue-edit";
export type DraftStatus =
  | "saved"
  | "invalid"
  | "saving"
  | "offline"
  | "auth"
  | "conflict"
  | "recovery"
  | "modeChanged"
  | "error";
export interface DraftView {
  status: DraftStatus;
  head: FormDraft;
  count: number;
  message?: string;
}
interface DraftPorts {
  sessionId: string;
  persist(queue: DraftQueue): Promise<void>;
  send(request: DraftWrite): Promise<WriteResult>;
  change(view: DraftView): void;
  load(jsonData: string, mode?: "refresh"): void;
  online(): boolean;
}

export class DraftAutosave {
  private timer?: ReturnType<typeof setTimeout>;
  private stored: Promise<void> = Promise.resolve();
  private sending?: Promise<void>;
  private status: DraftStatus = "saved";
  private remote?: FormDraft;
  private closed = false;
  private resolving = false;
  private discarding?: Promise<DiscardResult>;
  private unreadableWinner = false;
  private deferredFlush = false;
  private editRevision = 0;
  private receipt?: {revision: number; submitted: string; head: FormDraft};
  private editLifetime = new AbortController();

  constructor(
    private queue: DraftQueue,
    private readonly ports: DraftPorts,
  ) {}

  static empty(base: FormDraft): DraftQueue {
    return { base, edits: [], next: 1, sealed: 0 };
  }

  open(server: FormDraft) {
    if (!this.queue.edits.length && this.queue.rawText === undefined) this.queue = DraftAutosave.empty(server);
    else if (
      this.queue.recovery ||
      this.queue.rawText !== undefined ||
      this.queue.request ||
      (this.queue.edits.length > 0 && !this.sameLocal(server)) ||
      !sameObservation(this.queue.base, server)
    ) {
      this.remote = server;
      this.show("recovery");
      return;
    } else {
      this.ports.load(this.localDocument);
      this.show("saving");
      void this.flush();
      return;
    }
    this.show(this.ports.online() ? "saved" : "offline");
  }

  private sameLocal(server: FormDraft) {
    return (
      canonicalSurvey(this.localDocument) === canonicalSurvey(server.jsonData)
    );
  }

  get localDocument() {
    return this.queue.edits.at(-1)?.jsonData ?? this.queue.base.jsonData;
  }

  get isSaved() {
    return this.status === "saved" && !this.hasLocalWork;
  }
  get hasLocalWork() { return this.queue.edits.length > 0 || this.queue.rawText !== undefined; }
  get rawText() { return this.queue.rawText; }
  get editingPaused() { return this.closed || !!this.remote; }
  get editSignal() { return this.editLifetime.signal; }
  get revision() { return this.editRevision; }
  get acceptedDocument() {
    return this.receipt?.revision === this.revision && this.receipt.head === this.savedHead ? this.receipt.submitted : undefined;
  }
  recordJsonInput(raw:string, valid?:string, error?:string) {
    if (this.closed || this.remote) return;
    this.editRevision++;
    this.queue = {...this.queue,rawText:valid === undefined ? raw : undefined,rawTextError:error};
    if (valid !== undefined) this.edit(valid);
    if (this.status === "saved" || this.status === "invalid") this.show("saved");
    void this.persist().catch(() => {});
  }
  applyProposal(original: string | undefined, proposal: string, revision=this.revision) {
    if (this.closed || this.remote || this.rawText !== undefined || revision !== this.revision || original !== this.localDocument) return false;
    this.edit(proposal);
    return true;
  }
  get serverMoved() {
    return (
      !!this.remote && (this.remote.contentHash !== this.queue.base.contentHash ||
        (this.queue.base.version === "0" && !sameObservation(this.queue.base,this.remote)))
    );
  }

  get savedHead() {
    return this.queue.base;
  }

  private canDiscard(observed: FormDraft) {
    return !this.paused() && !this.sending && this.isSaved && this.ports.online() &&
      observed.activeNumber != null && observed.hasUnpublishedChanges &&
      observed.activeNumber === this.savedHead.activeNumber && sameObservation(observed, this.savedHead);
  }

  async discard(observed: FormDraft, send: DiscardRequest): Promise<DiscardResult> {
    const changed = {kind: "error", message: "The draft changed. Review it before discarding."} as const;
    if (this.discarding || !this.canDiscard(observed)) return changed;
    this.discarding = this.sendDiscard(observed, send);
    try {
      return await this.discarding;
    } finally {
      this.discarding = undefined;
      this.finishDiscard();
    }
  }

  private finishDiscard() {
    const deferred = this.deferredFlush;
    this.deferredFlush = false;
    if (this.paused()) return;
    if (!this.ports.online()) return this.show("offline");
    if (deferred && this.hasLocalWork) void this.flush();
  }

  private async sendDiscard(observed: FormDraft, send: DiscardRequest): Promise<DiscardResult> {
    await this.stored;
    if (!this.canDiscard(observed)) return {kind: "error", message: "The draft changed. Review it before discarding."};
    const {version, baselineToken} = observed;
    const result = await send({version, baselineToken}).catch(unreachable);
    if (result.kind === "saved") return this.store(() => this.installDiscard(result));
    if (result.kind === "stale") this.discardConflict(result.head);
    if (result.kind === "auth" || result.kind === "modeChanged") this.show(result.kind, result.message);
    return result;
  }

  private discardConflict(head?: FormDraft) {
    if (head) {
      if (this.hasLocalWork) this.publicationConflict(head);
      return;
    }
    this.unreadableWinner = true;
    this.show("error", "Reload to read the changed draft. Your local changes are kept on this device.");
  }

  get needsDiscardReload() { return this.unreadableWinner; }

  async reloadAfterDiscard(reload: () => void) {
    const revision = this.revision;
    if (this.unreadableWinner && this.hasLocalWork) {
      this.queue = {...this.queue, recovery: true};
      await this.persist();
    }
    if (this.closed || revision !== this.revision) return false;
    reload();
    return true;
  }

  private async installDiscard(result: Extract<WriteResult, {kind: "saved"}>): Promise<WriteResult> {
    // The tab keeps its journal session when only the Creator remounts.
    const next = {...DraftAutosave.empty(result.head), next: this.queue.next};
    const clean = !this.hasLocalWork && await this.ports.persist(next).then(() => true, () => false);
    if (this.hasLocalWork || this.remote) {
      this.publicationConflict(result.head);
      return {kind: "error", message: "The server reset the draft. Your newer local changes were kept."};
    }
    this.queue = next;
    this.editRevision++;
    if (!this.closed) this.ports.load(result.head.jsonData);
    if (!clean) {
      const message = "The draft was reset, but this device could not confirm local cleanup.";
      this.show("error", message);
      return {kind:"error", message};
    }
    this.show("saved");
    return result;
  }

  publicationConflict(head: FormDraft, message?: string) {
    this.editLifetime.abort();
    this.editRevision++;
    this.remote = head;
    this.show("conflict", message);
  }

  reviewHead(reviewed: FormDraft, fresh: FormDraft) {
    if (this.closed || this.remote !== reviewed) return false;
    if (!sameObservation(reviewed, fresh)) {
      this.remote = fresh;
      this.show(this.status, "Someone saved again. Review the newer server version before choosing.");
      return false;
    }
    return true;
  }

  async resolveReviewed(keepLocal: boolean, reviewed: FormDraft, fresh: FormDraft) {
    if (this.reviewHead(reviewed, fresh)) await this.resolve(keepLocal);
  }

  async refreshPublishedHead(head: FormDraft): Promise<void> {
    const changed = await this.store(async () => {
      if (this.closed || this.remote || this.discarding || this.unreadableWinner || this.olderHead(head)) return false;
      return this.storePublishedHead(head);
    });
    if (changed) await this.refreshPublishedHead(head);
  }
  private olderHead(head:FormDraft) {
    const version = BigInt(head.version);
    return version < BigInt(this.queue.base.version) || version < BigInt(this.queue.observedVersion ?? "0") ||
      (head.activeNumber ?? 0) < (this.queue.base.activeNumber ?? 0);
  }
  private async storePublishedHead(head:FormDraft) {
    const previous = this.queue;
    const pending = this.hasLocalWork;
    const preserve = pending && !sameObservation(previous.base,head);
    const base = preserve ? {...previous.base,activeNumber:head.activeNumber,hasUnpublishedChanges:true} : head;
    const next = {...previous,base,observedVersion:head.version};
    await this.ports.persist(next);
    if (this.closed || this.remote) return false;
    if (this.queue !== previous) return true;
    this.queue = next;
    if (!pending && head.jsonData !== previous.base.jsonData) this.ports.load(head.jsonData,"refresh");
    this.show(!pending && this.status === "error" ? "saved" : this.status);
    return false;
  }

  private show(status: DraftStatus, message?: string) {
    if (this.remote && status !== "conflict" && status !== "recovery") return;
    if (status === "saved" && this.rawText !== undefined) status = "invalid";
    this.status = status;
    if (!this.closed)
      this.ports.change({
        status,
        message: status === "invalid" ? this.queue.rawTextError : message,
        head: this.remote ?? this.queue.base,
        count: this.queue.edits.length,
      });
  }

  private persist(snapshot = this.queue) {
    return this.store(() => this.ports.persist(snapshot));
  }
  private store<T>(write:()=>Promise<T>) {
    const result = this.stored
      .catch(() => {})
      .then(write);
    this.stored = result.then(() => {});
    void this.stored.catch(() =>
      this.show(this.remote ? this.status : "error", "Could not keep changes on this device."),
    );
    return result;
  }

  edit(jsonData: string, records: LocalEdit["records"] = []) {
    if (this.closed || this.remote) return;
    if (!records.length && jsonData === this.localDocument) return;
    this.editRevision++;
    this.queue = queueEdit(this.queue, jsonData, records);
    const persisted = this.persist();
    if (!this.paused()) this.show("saving");
    void persisted.then(
      () => {
        if (!this.ports.online() && !this.remote && !this.paused()) this.show("offline");
      },
      () => {},
    );
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), 1500);
  }

  flush(): Promise<void> {
    if (this.editingPaused) return this.sending ?? Promise.resolve();
    if (this.unreadableWinner || this.discarding) {
      this.deferredFlush = !!this.discarding;
      return Promise.resolve();
    }
    clearTimeout(this.timer);
    this.queue = { ...this.queue, sealed: this.queue.next - 1 };
    if (this.sending) return this.sending;
    this.sending = this.drain()
      .catch(() => this.show("error", "Draft could not be saved. Retry to keep your changes."))
      .finally(() => {
        this.sending = undefined;
      });
    return this.sending;
  }

  private async drain() {
    while (this.canDrain()) {
      const edit = this.queue.edits[0];
      if (edit.saveNo > this.queue.sealed) return;
      await this.persist();
      if (!this.ports.online()) return this.show("offline");
      if (this.paused()) return;
      if (!(await this.sendFirst(edit))) return;
    }
    if (this.remote || this.queue.edits.length) return;
    await this.persist();
    if (!this.queue.edits.length) this.show(this.ports.online() ? "saved" : "offline");
  }

  private canDrain() {
    return !this.closed && !this.remote && this.queue.edits.length > 0;
  }

  private paused() {
    return this.editingPaused || this.unreadableWinner || this.status === "auth" || this.status === "modeChanged";
  }

  private async prepare(edit: LocalEdit) {
    const { base } = this.queue;
    const batch = edit.records.length
      ? await journalBatch(this.ports.sessionId, edit, base)
      : undefined;
    return { version: base.version, baselineToken:base.baselineToken, jsonData: edit.jsonData, batch };
  }

  private async sendFirst(edit: LocalEdit) {
    const retry = !!this.queue.request;
    let request: DraftWrite;
    try {
      if (!hasBaseline(this.queue.base)) return this.requireRecovery();
      if (this.queue.rejected) return this.correctRejected();
      request = this.queue.request ?? (await this.prepare(edit));
      if (!sameObservation(request,this.queue.base)) return this.requireRecovery();
    } catch {
      return this.requireRecovery();
    }
    if (this.editingPaused) return false;
    this.queue = { ...this.queue, request };
    return this.sendQueued(request, retry);
  }

  private async correctRejected() {
    const last = this.queue.edits.at(-1)!;
    if (last.jsonData === this.queue.request?.jsonData) {
      this.show("error","Correct the rejected document before retrying.");
      return false;
    }
    const {version, baselineToken} = this.queue.base;
    const request = {version, baselineToken,jsonData:last.jsonData};
    this.queue = {...this.queue,rejected:false,request,replacementThrough:last.saveNo,sealed:Math.max(this.queue.sealed,last.saveNo)};
    return this.sendQueued(request, false);
  }

  private async sendQueued(request: DraftWrite, retry: boolean) {
    await this.persist();
    if (this.editingPaused) return false;
    const revision = this.revision;
    const result = await this.ports.send(request).catch(unreachable);
    if (result.kind === "saved") this.receipt = {revision, submitted: request.jsonData, head: result.head};
    return this.remote ? false : this.applyResult(result, retry);
  }

  private async requireRecovery() {
    if (this.editingPaused) return false;
    this.remote = this.queue.base;
    this.queue = { ...this.queue, recovery: true };
    await this.persist();
    this.show(
      "recovery",
      "The changes could not be replayed. Your local copy is available.",
    );
    return false;
  }

  private async acknowledge(head: FormDraft) {
    this.queue = {
      ...this.queue,
      request: undefined,
      replacementThrough:undefined,
      base: head,
      edits: this.queue.edits.filter(edit => edit.saveNo > (this.queue.replacementThrough ?? this.queue.edits[0].saveNo)),
    };
    await this.persist();
    return true;
  }

  private async applyResult(result: WriteResult, retry: boolean) {
    if (result.kind === "saved") return this.acknowledge(result.head);
    if (result.kind === "stale") return this.reconcile(result, retry);
    if (result.kind === "rejected") {
      this.queue = {...this.queue,rejected:true};
      await this.persist();
      this.show("error",result.message);
      return false;
    }
    if (result.kind === "auth" && !retry) {
      this.queue = { ...this.queue, request: undefined };
      await this.persist();
    }
    this.show(result.kind, result.message);
    return false;
  }

  private async reconcile(result: Extract<WriteResult, {kind: "stale"}>, retry: boolean) {
    const sameBase = result.head.contentHash === this.queue.base.contentHash;
    if (sameBase && this.queue.base.version !== "0" && !retry && !result.acknowledged) {
      this.queue = { ...this.queue, base: result.head, request: undefined };
      await this.persist();
      return true;
    }
    this.publicationConflict(result.head);
    return false;
  }

  private resolvedQueue(remote:FormDraft, keepLocal:boolean) {
    const empty = {...DraftAutosave.empty(remote), next:this.queue.next};
    if (!keepLocal) return empty;
    if (canResumeAt(this.queue, remote)) return {...this.queue,base:remote};
    const json = this.queue.edits.length ? this.localDocument : remote.jsonData;
    const replacement = json === remote.jsonData ? empty : queueEdit(empty,json,[]);
    return {...replacement,rawText:this.queue.rawText,rawTextError:this.queue.rawTextError};
  }
  async resolve(keepLocal: boolean) {
    const remote = this.remote;
    const keepCanvas = keepLocal && this.status === "conflict" && this.queue.edits.length > 0;
    await this.sending;
    if (this.remote !== remote) return;
    if (this.closed || !remote || this.resolving || !hasBaseline(remote)) return;
    const next = this.resolvedQueue(remote,keepLocal);
    this.resolving = true;
    try {
      await this.persist(next);
      this.queue = next;
      this.remote = undefined;
      this.editLifetime = new AbortController();
      if (!keepCanvas) this.ports.load(this.localDocument);
      this.show("saving");
      await this.flush();
    } finally { this.resolving = false; }
  }

  async resume() {
    if (this.remote || this.unreadableWinner) return;
    if (this.status === "auth" || this.status === "error") this.show("saving");
    await this.flush();
  }

  async close() {
    this.closed = true;
    this.editLifetime.abort();
    clearTimeout(this.timer);
    await this.sending;
    await this.discarding;
    await this.stored;
  }
}

function unreachable(): WriteResult {
  return { kind: "offline", message: "Could not reach the server." };
}
