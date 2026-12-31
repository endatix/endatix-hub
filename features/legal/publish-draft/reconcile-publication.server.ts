import "server-only";

import type {
  LegalDocumentKind,
  LegalVersionText,
} from "@/lib/endatix-api/legal/types";
import type { LegalAdmin } from "../shared/require-legal-admin.server";
import { readLegalDraft } from "../shared/read-legal-draft.server";
import type { PublicationAttempt, PublicationOutcome } from "./publication";

function isThisAttempt(
  version: LegalVersionText,
  { markdown, change, effectiveAt }: PublicationAttempt,
  userId: string,
): boolean {
  return (
    String(version.publishedByUserId) === userId &&
    version.markdown === markdown &&
    version.change === change &&
    (!effectiveAt ||
      Date.parse(version.effectiveAt) === Date.parse(effectiveAt))
  );
}

/** Reads the document back to learn what became of an attempt that got no plain answer. */
export async function reconcilePublication(
  { legal, userId }: LegalAdmin,
  kind: LegalDocumentKind,
  attempt: PublicationAttempt,
): Promise<PublicationOutcome> {
  const read = await readLegalDraft(legal, kind);
  if (!read.success) return { status: "unknown" };

  const document = read.data;
  if (document.publishedNumber <= attempt.publishedNumber) {
    const status =
      document.version === attempt.version ? "unconfirmed" : "changed";
    return { status, document };
  }

  const number = attempt.publishedNumber + 1;
  const version = await legal.getVersion(kind, number);
  if (!version.success) return { status: "unknown" };
  return isThisAttempt(version.data, attempt, userId)
    ? { status: "published", document }
    : { status: "overtaken", document, number };
}
