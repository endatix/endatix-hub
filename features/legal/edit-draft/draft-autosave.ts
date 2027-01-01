import type { LegalDocumentDetail } from "@/lib/endatix-api/legal/types";

export const AUTOSAVE_DELAY_MS = 1_000;
/** Refused saves sent again in a row before the draft says it failed. */
const MAX_RESENDS = 2;

/** What a save answered. A rejected call means nobody knows whether it landed. */
export type SaveDraftOutcome =
  | { status: "saved"; document: LegalDocumentDetail }
  | { status: "conflict"; document: LegalDocumentDetail }
  | { status: "failed"; message: string };

export type SaveDraft = (
  markdown: string,
  version: string,
) => Promise<SaveDraftOutcome>;

export type DraftStatus =
  | "saved"
  | "unsaved"
  | "saving"
  | "blank"
  | "failed"
  | "conflict";

export interface DraftState {
  status: DraftStatus;
  text: string;
  /** The server's copy; in a conflict, the one the other admin saved. */
  document: LegalDocumentDetail;
  /** Why the last save failed. */
  message?: string;
  /** The admin's own text, kept after they chose the other admin's. */
  replacedText?: string;
}

const UNREACHABLE = "The server could not be reached.";
const REFUSED = "The server kept refusing this save.";

/**
 * Owns one document's draft text and version: every write that names the version goes through here, so the
 * admin never conflicts with themselves. One save runs at a time and only the newest text waits for it.
 */
export class DraftAutosave {
  state: DraftState;
  private timer?: ReturnType<typeof setTimeout>;
  private saving = false;
  /** The save or other write now running; a document takes one at a time. */
  private inFlight?: Promise<void>;
  /** Texts sent without an answer: any of them may be what the server holds. */
  private readonly unanswered = new Set<string>();
  /** What was sent for a saved version: the server may store it differently. */
  private acknowledged?: { version: string; text: string };
  private resends = 0;
  private readonly listeners = new Set<() => void>();

  constructor(
    document: LegalDocumentDetail,
    private readonly save: SaveDraft,
  ) {
    this.state = {
      status: "saved",
      text: document.draftMarkdown ?? "",
      document,
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.state;

  /** Whether leaving the page now could lose text. */
  get hasUnsavedText(): boolean {
    return (
      this.saving ||
      this.unanswered.size > 0 ||
      this.state.text !== this.savedText
    );
  }

  private get savedText(): string {
    const { version, draftMarkdown } = this.state.document;
    return this.acknowledged?.version === version
      ? this.acknowledged.text
      : (draftMarkdown ?? "");
  }

  edit(text: string) {
    this.update({ text, replacedText: undefined });
    if (this.state.status === "conflict") return;
    this.update({ status: this.pendingStatus() });
    this.cancelTimer();
    this.timer = setTimeout(() => this.flush(), AUTOSAVE_DELAY_MS);
  }

  /** Saves what waits, without waiting for the admin to pause. */
  flush() {
    this.cancelTimer();
    this.send();
  }

  /** Saves what waits and answers once nothing runs; a status other than saved says why it could not. */
  async settle(): Promise<DraftState> {
    await this.idle();
    this.flush();
    await this.idle();
    return this.state;
  }

  /**
   * Runs a write that moves the version, such as publishing, with no save beside it, and takes the document it
   * answers with.
   */
  async write<T extends { document?: LegalDocumentDetail }>(
    run: (latest: LegalDocumentDetail) => Promise<T>,
  ): Promise<T> {
    await this.idle();
    const { promise, resolve } = Promise.withResolvers<void>();
    this.inFlight = promise;
    let document: LegalDocumentDetail | undefined;
    try {
      const outcome = await run(this.state.document);
      document = outcome.document;
      return outcome;
    } finally {
      this.inFlight = undefined;
      resolve();
      if (document) this.adopt(document);
      if (!this.timer) this.send();
    }
  }

  retry() {
    this.flush();
  }

  /** The admin's text replaces the draft they were shown. */
  keepMine() {
    this.update({ status: this.pendingStatus() });
    this.flush();
  }

  takeTheirs() {
    this.cancelTimer();
    this.unanswered.clear();
    this.update({
      status: "saved",
      text: this.state.document.draftMarkdown ?? "",
      replacedText: this.state.text,
    });
  }

  /** A document the page was read with again. It never replaces unsaved text or a newer copy. */
  observe(document: LegalDocumentDetail) {
    if (!this.isNewer(document)) return;
    // In a conflict the copy shown is theirs, so a later one of theirs replaces it.
    if (this.state.status === "conflict") return this.update({ document });
    if (this.hasUnsavedText) return;
    this.take(document);
  }

  /**
   * A write's answer. Unlike a read it may carry another admin's draft under a version the next save would
   * name, so unsaved text is never carried over one the admin has not seen.
   */
  private adopt(document: LegalDocumentDetail) {
    if (!this.isNewer(document) || this.state.status === "conflict") {
      return this.observe(document);
    }
    if (!this.hasUnsavedText) return this.take(document);
    if (this.isOtherText(document)) {
      this.cancelTimer();
      return this.update({ status: "conflict", document });
    }
    this.update({ document });
    this.update({ status: this.pendingStatus() });
  }

  private take(document: LegalDocumentDetail) {
    this.update({
      status: "saved",
      document,
      text: document.draftMarkdown ?? "",
    });
  }

  private isNewer({ version }: LegalDocumentDetail): boolean {
    return BigInt(version) > BigInt(this.state.document.version);
  }

  private async idle() {
    while (this.inFlight) await this.inFlight;
  }

  private send() {
    const { status, text, document } = this.state;
    if (this.inFlight || status === "conflict" || !this.hasUnsavedText) return;
    if (!text.trim()) return;
    this.inFlight = this.transmit(text, document.version);
  }

  private async transmit(text: string, version: string) {
    this.saving = true;
    this.update({ status: "saving", message: undefined });
    const outcome = await this.save(text, version).catch(
      (): SaveDraftOutcome => ({ status: "failed", message: UNREACHABLE }),
    );
    this.saving = false;
    this.inFlight = undefined;
    this.receive(outcome, text);
  }

  private receive(outcome: SaveDraftOutcome, sent: string) {
    if (outcome.status === "failed") return this.fail(sent, outcome.message);

    if (outcome.status === "conflict" && this.isOtherText(outcome.document)) {
      this.update({ status: "conflict", document: outcome.document });
      return;
    }

    this.resends = outcome.status === "saved" ? 0 : this.resends + 1;
    if (outcome.status === "saved") {
      this.acknowledged = { version: outcome.document.version, text: sent };
    }
    this.unanswered.clear();
    this.update({ document: outcome.document });
    if (this.resends > MAX_RESENDS) return this.refuse();
    this.update({ status: this.pendingStatus() });
    // A pending timer means the admin is still typing.
    if (!this.timer) this.send();
  }

  /**
   * Whether a refused write met text this admin has not seen. Publishing and Required move the version too,
   * and their own save may have landed unanswered: then the text is one they know, and it is sent again.
   */
  private isOtherText({ draftMarkdown }: LegalDocumentDetail): boolean {
    const stored = draftMarkdown ?? "";
    return (
      stored !== (this.state.document.draftMarkdown ?? "") &&
      !this.unanswered.has(stored)
    );
  }

  private fail(sent: string, message: string) {
    this.resends = 0;
    this.unanswered.add(sent);
    this.update({ status: "failed", message });
  }

  private refuse() {
    this.resends = 0;
    this.update({ status: "failed", message: REFUSED });
  }

  private pendingStatus(): DraftStatus {
    if (!this.hasUnsavedText) return "saved";
    if (!this.state.text.trim()) return "blank";
    return this.saving ? "saving" : "unsaved";
  }

  private cancelTimer() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private update(changes: Partial<DraftState>) {
    this.state = { ...this.state, ...changes };
    this.listeners.forEach((listener) => listener());
  }
}

const drafts = new Map<string, DraftAutosave>();

// Unsaved text outlives its editor, so the leave warning and the retry follow the drafts, not the page.
function warnBeforeUnload(event: BeforeUnloadEvent) {
  const unsaved = [...drafts.values()].some((draft) => draft.hasUnsavedText);
  if (unsaved) event.preventDefault();
}

const retryDrafts = () => drafts.forEach((draft) => draft.retry());

/**
 * The browser keeps one owner per document, so text survives leaving the page and coming back, and a page
 * shown from the router cache cannot bring older text back. The server never shares one between requests.
 */
export function draftFor(
  document: LegalDocumentDetail,
  save: SaveDraft,
): DraftAutosave {
  if (typeof window === "undefined") return new DraftAutosave(document, save);
  const draft = drafts.get(document.kind) ?? new DraftAutosave(document, save);
  drafts.set(document.kind, draft);
  window.addEventListener("beforeunload", warnBeforeUnload);
  window.addEventListener("online", retryDrafts);
  return draft;
}

export const clearDraftsForTests = () => drafts.clear();
