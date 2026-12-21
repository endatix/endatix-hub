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
}

export interface TermsVersionSummary {
  number: number;
  change: LegalChange;
  textHash: string;
  effectiveAt: string;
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
