import type {
  LegalChange,
  LegalDocumentDetail,
} from "@/lib/endatix-api/legal/types";

/** What the admin reviewed and asked to publish. */
export interface PublicationAttempt {
  change: LegalChange;
  effectiveAt?: string;
  /** The document version of the reviewed draft. */
  version: string;
  /** Versions published before this attempt. */
  publishedNumber: number;
  markdown: string;
}

export type PublicationOutcome =
  | { status: "published"; document: LegalDocumentDetail }
  /** Another publish took the number this one was after. */
  | { status: "overtaken"; document: LegalDocumentDetail; number: number }
  /** Nothing was published: the document moved since the review. */
  | { status: "changed"; document: LegalDocumentDetail }
  /** Nothing was published and nothing moved, so the same attempt is safe to send again. */
  | { status: "unconfirmed"; document: LegalDocumentDetail }
  | { status: "refused"; message: string; document?: undefined }
  /** The document could not be read back; nothing is known. */
  | { status: "unknown"; document?: undefined };
