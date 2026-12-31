import type { LegalDocumentDetail } from "@/lib/endatix-api/legal/types";

/** What a slice needs from the draft's owner to write beside the autosave. */
export interface DraftWriter {
  readonly hasUnsavedText: boolean;
  /** Saves what waits; a status other than saved says why it could not. */
  settle(): Promise<{
    status: string;
    text: string;
    document: LegalDocumentDetail;
  }>;
  /**
   * Runs one write with no save beside it and takes the document it answers with. `latest` is the copy no
   * save can move while the write runs.
   */
  write<T extends { document?: LegalDocumentDetail }>(
    run: (latest: LegalDocumentDetail) => Promise<T>,
  ): Promise<T>;
}
