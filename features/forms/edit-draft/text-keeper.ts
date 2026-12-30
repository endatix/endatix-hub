import { writerHash } from "@endatix/survey-journal/hash";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";
import type {
  TextSlot,
  TextToKeep,
  UnsavedText,
} from "@/lib/survey-features/draft-autosave/text-copies";

/** How long after the last keystroke text that cannot be saved is stored. */
export const KEEP_TEXT_MS = 500;

type Canvas = Pick<
  DraftAutosave,
  "onScreen" | "savedHead" | "publicationConflict"
>;

/** A kept text; its fingerprint may still be on its way. */
export type Offered = TextToKeep & { id: string; at: number };

/** Why this text cannot be saved; `undefined` when it can. */
export type TextCheck = (text: string) => UnsavedText["reason"] | undefined;

/** Puts a kept text in the JSON tab, now or once the tab opens; `false` when the tab cannot take it. */
export type ShowText = (text: string, isWanted: () => boolean) => boolean;

/**
 * Decides when the JSON tab's text is kept on the device: while it cannot be saved, until a text that
 * can is on the server. It also offers what no designer shows any more.
 */
class Keeper {
  private waiting?: { text: string; check: TextCheck; draft: string };
  private timer?: ReturnType<typeof setTimeout>;
  /** Fingerprint of the draft the text was typed on. */
  private baseHash?: Promise<string>;
  private isCommitted = false;
  private unsent = 0;
  private isMovedText = false;
  private isKept = false;
  /** Typed since the autosave last took the text. */
  private isTyped = false;
  /** The record of the text the JSON tab shows, known before its write ends. */
  private own?: Offered;
  /** The opened text the JSON tab is to show. */
  private wanted?: Offered;
  /** Only the newest write says what is kept. */
  private writes = 0;
  private left: Offered[];
  /** The JSON tab shows a text that was opened from an offer. */
  private isShowing = false;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly slot: TextSlot,
    private readonly canvas: Canvas,
    private readonly head: FormDraft,
  ) {
    this.left = slot.texts;
  }

  /** The author changed the text of the JSON tab. */
  edited(text: string, check: TextCheck) {
    // The draft it was typed on: a load may replace it before the text is kept.
    const draft = this.stopWaiting()?.draft ?? this.canvas.onScreen;
    this.isTyped = true;
    this.isKept = false;
    this.waiting = { text, check, draft };
    this.timer = setTimeout(() => this.flush(), KEEP_TEXT_MS);
  }

  /** Stores what still waits, now; `true` when the last text is kept. */
  flush() {
    const last = this.stopWaiting();
    if (!last) return this.isKept;
    const { text } = last;
    const reason = last.check(text);
    this.isKept = !!reason;
    if (!reason) return false;
    // This write takes the record over: the server no longer clears it.
    this.isCommitted = false;
    const baseHash = (this.baseHash ??= writerHash(last.draft));
    const id = this.own?.id ?? crypto.randomUUID();
    this.own = { id, text, reason, baseHash, at: Date.now() };
    const write = ++this.writes;
    // A refused write is known only later: a close after it says the text is lost.
    void this.slot.keepText(this.own).catch(() => {
      if (write === this.writes) this.isKept = false;
    });
    return true;
  }

  /** The text was handed to the autosave. */
  committed() {
    this.stopWaiting();
    this.isCommitted = true;
    this.isTyped = false;
    this.baseHash = undefined;
    this.clearSaved();
  }

  /** How many edits the server does not have yet. */
  queued(count: number) {
    this.unsent = count;
    this.clearSaved();
  }

  /** The author threw the text away. */
  drop() {
    this.stopWaiting();
    this.isCommitted = false;
    this.isTyped = false;
    this.isMovedText = false;
    this.isKept = false;
    this.wanted = undefined;
    this.clear();
  }

  /** The author threw away every change: also what earlier tabs left, which the caller deletes. */
  dropAll() {
    this.drop();
    this.left = [];
    this.changed();
  }

  /** Left texts, newest first. */
  offered() {
    return this.left;
  }

  /** The text to offer now: none while the JSON tab shows an opened one. */
  offer = () => (this.isShowing ? undefined : this.left[0]);

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Whether the draft changed since this text was typed. */
  async isMoved(kept: Offered) {
    const baseHash = await kept.baseHash;
    return !!baseHash && baseHash !== (await writerHash(this.canvas.onScreen));
  }

  /**
   * Makes a left text this tab's own and has `show` put it in the JSON tab. `false` when another tab
   * has it, which also ends the offer, when the tab holds text that is not saved, or when `show`
   * does not take it. `show` may put it there later, so only while `isWanted()`.
   */
  async open(kept: Offered, show: ShowText = () => true) {
    // Taking another record now would let a later write or save replace it.
    if (this.isTyped || this.isCommitted) return false;
    const now = await this.take(kept.id);
    if (!now) return false;
    const isMoved = await this.isMoved(now);
    this.wanted = now;
    if (!show(now.text, () => this.wanted === now)) {
      // Text typed meanwhile has its own record by now.
      if (!this.own) this.release();
      return false;
    }
    this.isShowing = true;
    this.forget(kept.id);
    this.own = now;
    this.isMovedText = isMoved;
    this.baseHash = now.baseHash ? Promise.resolve(now.baseHash) : undefined;
    return true;
  }

  private async take(id: string) {
    this.setAside();
    const now = await this.slot.adoptText(id);
    // Gone: another tab has it.
    if (!now) this.forget(id);
    return now;
  }

  /** The JSON tab no longer shows its text: what was kept and not handed over is offered. */
  setAside() {
    this.flush();
    this.wanted = undefined;
    this.isShowing = false;
    this.isTyped = false;
    this.isKept = false;
    this.isMovedText = false;
    // A committed text waits for the server, which clears it.
    const { own } = this;
    if (this.isCommitted || !own) return this.changed();
    this.own = undefined;
    this.baseHash = undefined;
    this.left = [own, ...this.left];
    this.release();
    this.changed();
  }

  discard({ id }: Offered) {
    this.forget(id);
    void this.slot.discardText(id).catch(() => {});
  }

  /** Saving a text whose draft changed goes through the "changed elsewhere" choice. */
  recording(record: (survey: object) => boolean) {
    return (survey: object) => {
      if (!this.isMovedText) return record(survey);
      const theirs = {
        ...this.head,
        ...this.canvas.savedHead,
        jsonData: this.canvas.onScreen,
      };
      if (!record(survey)) return false;
      this.isMovedText = false;
      this.canvas.publicationConflict(theirs);
      return true;
    };
  }

  private stopWaiting() {
    clearTimeout(this.timer);
    const last = this.waiting;
    this.waiting = undefined;
    return last;
  }

  private release() {
    void this.slot.releaseText().catch(() => {});
  }

  private clear() {
    this.writes += 1;
    this.own = undefined;
    this.baseHash = undefined;
    void this.slot.clearText().catch(() => {});
  }

  private clearSaved() {
    if (!this.isCommitted || this.unsent > 0) return;
    this.isCommitted = false;
    this.clear();
  }

  private forget(id: string) {
    this.left = this.left.filter((one) => one.id !== id);
    this.changed();
  }

  private changed() {
    this.listeners.forEach((listener) => listener());
  }
}

export type TextKeeper = Keeper;

export const textKeeper = (
  slot: TextSlot,
  canvas: Canvas,
  head: FormDraft,
): TextKeeper => new Keeper(slot, canvas, head);
