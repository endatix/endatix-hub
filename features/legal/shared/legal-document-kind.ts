import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";

export const LEGAL_DOCUMENT_NAMES: Record<LegalDocumentKind, string> = {
  terms: "Terms of Service",
  privacy: "Privacy notice",
};

/** A kind that arrived from the client goes into an API path, so it is checked. */
export const isLegalDocumentKind = (kind: string): kind is LegalDocumentKind =>
  Object.hasOwn(LEGAL_DOCUMENT_NAMES, kind);
