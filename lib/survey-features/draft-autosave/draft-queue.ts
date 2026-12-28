import type {
  DraftJournalBatch,
  FormDraft,
} from "@/lib/endatix-api/forms/draft-types";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { LocalEdit } from "./journal-batch";

/** One save. The survey is large, so its journal does not repeat it: the API's batch takes `jsonData` from here. */
export type DraftWrite = DraftObservation & {
  jsonData: string;
  batch?: Omit<DraftJournalBatch, "jsonData">;
};

export type WriteResult =
  | { kind: "saved"; head: FormDraft }
  | { kind: "stale"; head: FormDraft; acknowledged?: boolean }
  | {
      kind: "auth" | "offline" | "error" | "rejected" | "outdated";
      message: string;
    };

export type DiscardResult =
  | Exclude<WriteResult, { kind: "stale" }>
  | { kind: "stale"; head?: FormDraft };

/** One device's unsent work for one draft, as kept in IndexedDB. */
export interface DraftQueue {
  base: FormDraft;
  edits: LocalEdit[];
  next: number;
  sealed: number;
  /** The highest journal seq queued; a capture attached again starts after it. */
  lastSeq: number;
  request?: DraftWrite;
  replacementThrough?: number;
  recovery?: boolean;
  rejected?: boolean;
  /** Why the server refused the survey in `request`; it holds until a correction is sent. */
  rejection?: string;
  rawText?: string;
  /** Newest draft version whose live metadata was read; never a write precondition. */
  observedVersion?: string;
}

export type DraftStatus =
  | "saved"
  | "invalid"
  | "saving"
  /** Saving to the server works, but this device could not keep the edits. */
  | "unkept"
  | "offline"
  | "auth"
  /** The server no longer takes this page's saves, and never will: only a reload helps. */
  | "outdated"
  /** The survey does not fit in one request: an edit must make it smaller. */
  | "tooLarge"
  | "conflict"
  | "recovery"
  | "error";

export interface DraftView {
  status: DraftStatus;
  head: FormDraft;
  count: number;
  /** An edit waits for the publication to start. */
  isHeld: boolean;
  message?: string;
}

export interface DraftPorts {
  sessionId: string;
  persist(queue: DraftQueue): Promise<void>;
  send(request: DraftWrite): Promise<WriteResult>;
  change(view: DraftView): void;
  load(jsonData: string, mode?: "refresh"): void;
  online(): boolean;
}

export function emptyQueue(base: FormDraft): DraftQueue {
  return { base, edits: [], next: 1, sealed: 0, lastSeq: 0 };
}

/** A queue on a new base that keeps the tab's save numbers and journal seqs, so neither is reused. */
export function restartQueue(queue: DraftQueue, base: FormDraft): DraftQueue {
  return { ...emptyQueue(base), next: queue.next, lastSeq: queue.lastSeq };
}

/** The result of a request whose answer never arrived. */
export function unreachable(): WriteResult {
  return { kind: "offline", message: "Could not reach the server." };
}
