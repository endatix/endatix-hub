import { writerHash } from "@endatix/survey-journal/hash";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";
import type {
  KeptText,
  TextSlot,
  UnsavedText,
} from "@/lib/survey-features/draft-autosave/text-copies";

/** How long after the last keystroke text that cannot be saved is stored. */
export const KEEP_TEXT_MS = 500;

type Canvas = Pick<
  DraftAutosave,
  "onScreen" | "savedHead" | "publicationConflict"
>;

/** Why this text cannot be saved; `undefined` when it can. */
export type TextCheck = (text: string) => UnsavedText["reason"] | undefined;

/**
 * Decides when the JSON tab's text is kept on the device: while it cannot be saved, until a text that
 * can is on the server. It also offers what earlier tabs left.
 */
class Keeper {
  private waiting?: { text: string; check: TextCheck };
  private timer?: ReturnType<typeof setTimeout>;
  /** Fingerprint of the draft the text was typed on. */
  private baseHash?: Promise<string>;
  private isCommitted = false;
  private unsent = 0;
  private isMovedText = false;
  private isKept = false;
  /** Typed since the autosave last took the text. */
  private isTyped = false;
  /** The record this tab holds. */
  private stored?: KeptText;
  /** Only the newest write says what is kept. */
  private writes = 0;
  private left: KeptText[];

  constructor(
    private readonly slot: TextSlot,
    private readonly canvas: Canvas,
    private readonly head: FormDraft,
  ) {
    this.left = slot.texts;
  }

  /** The author changed the text of the JSON tab. */
  edited(text: string, check: TextCheck) {
    this.stopWaiting();
    this.isCommitted = false;
    this.isTyped = true;
    this.isKept = false;
    this.waiting = { text, check };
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
    const baseHash = (this.baseHash ??= writerHash(this.canvas.onScreen));
    const write = ++this.writes;
    // A refused write is known only later: a close after it says the text is lost.
    void this.slot.keepText({ text, reason, baseHash }).then(
      (stored) => {
        if (write === this.writes) this.stored = stored;
      },
      () => {
        if (write === this.writes) this.isKept = false;
      },
    );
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
    this.clear();
  }

  /** The author threw away every change: also what earlier tabs left, which the caller deletes. */
  dropAll() {
    this.drop();
    this.left = [];
  }

  /** Left texts, newest first. */
  offered() {
    return this.left;
  }

  /** Whether the draft changed since this text was typed. */
  async isMoved({ baseHash }: KeptText) {
    return !!baseHash && baseHash !== (await writerHash(this.canvas.onScreen));
  }

  /**
   * Makes a left text this tab's own and has `show` put it in the JSON tab. `false` when another tab
   * has it, which also ends the offer, when the tab holds text that is not saved, or when `show`
   * does not take it.
   */
  async open(kept: KeptText, show: () => boolean = () => true) {
    // Taking another record now would let a later write or save replace it.
    if (this.isTyped || this.isCommitted) return false;
    if (!(await this.slot.adoptText(kept.id))) {
      this.forget(kept.id);
      return false;
    }
    const isMoved = await this.isMoved(kept);
    if (!show()) {
      this.release();
      return false;
    }
    this.forget(kept.id);
    this.stored = kept;
    this.isMovedText = isMoved;
    const { baseHash } = kept;
    this.baseHash = baseHash ? Promise.resolve(baseHash) : undefined;
    return true;
  }

  /** The same autosave has a new designer: its JSON tab shows none of what this one kept. */
  reshown() {
    const kept = this.stored;
    // A committed text waits for the server, which clears it.
    if (!kept || this.isCommitted) return;
    this.stored = undefined;
    this.isTyped = false;
    this.isKept = false;
    this.isMovedText = false;
    this.baseHash = undefined;
    this.forget(kept.id);
    this.left = [kept, ...this.left];
    this.release();
  }

  discard({ id }: KeptText) {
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
    this.stored = undefined;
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
  }
}

export type TextKeeper = Keeper;

export const textKeeper = (
  slot: TextSlot,
  canvas: Canvas,
  head: FormDraft,
): TextKeeper => new Keeper(slot, canvas, head);
