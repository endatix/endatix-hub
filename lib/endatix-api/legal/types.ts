export type LegalDocumentKind = "terms" | "privacy";
export type LegalChange = "material" | "minor";
/** none while Terms are not Required; unavailable when Required Terms have no published version. */
export type TermsPending = "none" | "minor" | "material" | "unavailable";

/** The current published Terms or Privacy notice (`GET public/legal/{kind}`). */
export interface PublishedLegalDocument {
  kind: LegalDocumentKind;
  number: number;
  change: LegalChange;
  textHash: string;
  publishedAt: string;
  effectiveAt: string;
  markdown: string;
  /** The document's Required switch: signup and invitations need agreement. */
  required: boolean;
}

export interface TermsVersionSummary {
  number: number;
  change: LegalChange;
  textHash: string;
  effectiveAt: string;
}

/** A published version as platform admins read it (`admin/legal`). */
export interface AdminVersionSummary extends TermsVersionSummary {
  publishedAt: string;
  publishedByUserId: string;
}

/** One row of `GET admin/legal/documents/{kind}/versions`. */
export interface LegalVersionEntry extends AdminVersionSummary {
  /** null when that user no longer exists. */
  publishedByName: string | null;
}

/** What `POST admin/legal/documents/{kind}/versions` is asked. */
export interface LegalPublication {
  change: LegalChange;
  /** UTC; left out, the earliest time the API allows. */
  effectiveAt?: string;
  /** The version of the draft that was reviewed; sent as `If-Match`. */
  version: string;
}

/** Where the caller's organization stands on the current Terms (`GET legal/standing`). */
export interface TermsStanding {
  pending: TermsPending;
  current: TermsVersionSummary | null;
  lastAcceptedNumber: number | null;
  inForce: boolean;
  /** A tenant Admin in their own session. */
  canAccept: boolean;
}

/** A platform admin's view of one document (`GET admin/legal/documents/{kind}`). */
export interface LegalDocumentDetail {
  kind: LegalDocumentKind;
  /** Counts every write; sent back as `If-Match`. */
  version: string;
  required: boolean;
  /** 0 while nothing was published. */
  publishedNumber: number;
  draftMarkdown: string | null;
  hasUnpublishedChanges: boolean;
  current: AdminVersionSummary | null;
}

/** One published version with its text (`GET admin/legal/documents/{kind}/versions/{number}`). */
export interface LegalVersionText extends AdminVersionSummary {
  markdown: string;
}
