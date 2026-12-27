import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import {
  isDraftToken,
  sameObservation,
  type DraftObservation,
} from "@/lib/endatix-api/forms/draft-observation";
import type { DraftCore } from "./draft-core";
import {
  restartQueue,
  unreachable,
  type DiscardResult,
  type DraftQueue,
  type WriteResult,
} from "./draft-queue";

export type DiscardRequest = (
  proof: DraftObservation,
) => Promise<DiscardResult>;

/** What the discard flow needs from the autosave around it. */
export interface DiscardHost {
  saving(): boolean;
  paused(): boolean;
  flush(): Promise<void>;
}

/** `unkept`: the local work could not be stored, so the page did not reload. */
export type ReloadResult = "reloaded" | "unkept" | "changed";

const UNKEPT_RELOAD =
  "Your changes can't be kept on this device. Reload anyway to read the server version, or keep editing.";

const changed = {
  kind: "error",
  message: "The draft changed. Review it before discarding.",
} as const;

/** Resets the draft to the live form, holding autosave back until the server answers. */
export class DraftDiscard {
  private discarding?: Promise<DiscardResult>;
  private deferredFlush = false;
  private winnerUnreadable = false;

  constructor(
    private readonly core: DraftCore,
    private readonly host: DiscardHost,
  ) {}

  /** A 412 named no readable winner: the author reloads before saving again. */
  get unreadableWinner() {
    return this.winnerUnreadable;
  }
  get running() {
    return this.discarding;
  }

  /** True while saves wait; a save asked for during a discard runs once it ends. */
  holdsSaves() {
    if (!this.winnerUnreadable && !this.discarding) return false;
    this.deferredFlush = !!this.discarding;
    return true;
  }

  async discard(
    observed: FormDraft,
    send: DiscardRequest,
  ): Promise<DiscardResult> {
    if (this.discarding || !this.canDiscard(observed)) return changed;
    this.discarding = this.sendDiscard(observed, send);
    try {
      return await this.discarding;
    } finally {
      this.discarding = undefined;
      this.finishDiscard();
    }
  }

  /**
   * Reloads after an unreadable winner, keeping local work for recovery first. When this device
   * cannot keep it, nothing reloads: the author reloads anyway (losing it) or keeps editing.
   */
  async reloadAfterDiscard(
    reload: () => void,
    { anyway = false } = {},
  ): Promise<ReloadResult> {
    const { core } = this;
    const revision = core.editRevision;
    const kept = anyway || (await this.keepForRecovery());
    if (core.closed || revision !== core.editRevision) return "changed";
    if (!kept) {
      core.show("error", UNKEPT_RELOAD);
      return "unkept";
    }
    reload();
    return "reloaded";
  }

  private async keepForRecovery() {
    const { core } = this;
    if (!this.winnerUnreadable || !core.hasLocalWork) return true;
    core.queue = { ...core.queue, recovery: true };
    return core.persist().then(
      () => true,
      () => false,
    );
  }

  private canDiscard(observed: FormDraft) {
    const { core, host } = this;
    const idle =
      !host.paused() && !host.saving() && core.isSaved && core.ports.online();
    return idle && this.sameUnpublishedHead(observed);
  }

  /** Whether the live version is still the one the author saw is for the server to say, by its token. */
  private sameUnpublishedHead(observed: FormDraft) {
    return (
      isDraftToken(observed.liveTargetToken) &&
      observed.hasUnpublishedChanges &&
      sameObservation(observed, this.core.queue.base)
    );
  }

  private finishDiscard() {
    const deferred = this.deferredFlush;
    this.deferredFlush = false;
    if (this.host.paused()) return;
    if (!this.core.ports.online()) return this.core.show("offline");
    if (deferred && this.core.hasLocalWork) void this.host.flush();
  }

  private async sendDiscard(
    observed: FormDraft,
    send: DiscardRequest,
  ): Promise<DiscardResult> {
    await this.core.stored;
    if (!this.canDiscard(observed)) return changed;
    const { version, baselineToken } = observed;
    const result = await send({ version, baselineToken }).catch(unreachable);
    if (result.kind === "saved")
      return this.core.store(() => this.installDiscard(result));
    if (result.kind === "stale") this.discardConflict(result.head);
    if (result.kind === "auth") this.core.show(result.kind, result.message);
    return result;
  }

  private discardConflict(head?: FormDraft) {
    if (head) {
      if (this.core.hasLocalWork) this.core.publicationConflict(head);
      return;
    }
    this.winnerUnreadable = true;
    this.core.show(
      "error",
      "The draft changed on the server. Reload to read it.",
    );
  }

  private async installDiscard(
    result: Extract<WriteResult, { kind: "saved" }>,
  ): Promise<WriteResult> {
    const { core } = this;
    // The tab keeps its journal session when only the Creator remounts.
    const next = restartQueue(core.queue, result.head);
    const clean = !core.hasLocalWork && (await this.cleared(next));
    if (core.hasLocalWork || core.remote) return this.keptLocal(result.head);
    this.adopt(next);
    return clean ? this.installed(result) : this.uncleaned();
  }

  private cleared(next: DraftQueue) {
    return this.core.ports.persist(next).then(
      () => true,
      () => false,
    );
  }

  private keptLocal(head: FormDraft): WriteResult {
    this.core.publicationConflict(head);
    const message =
      "The server reset the draft. Your newer local changes were kept.";
    return { kind: "error", message };
  }

  private adopt(next: DraftQueue) {
    const { core } = this;
    const previous = core.queue;
    core.queue = next;
    core.editRevision++;
    if (core.closed) return;
    try {
      core.ports.load(next.base.jsonData);
    } catch (error) {
      // The canvas still shows the discarded survey: on its old version, the server refuses to save it.
      core.queue = previous;
      throw error;
    }
  }

  private installed(result: WriteResult) {
    this.core.show("saved");
    return result;
  }

  private uncleaned(): WriteResult {
    const message =
      "The draft was reset, but this device could not confirm local cleanup.";
    this.core.show("error", message);
    return { kind: "error", message };
  }
}
