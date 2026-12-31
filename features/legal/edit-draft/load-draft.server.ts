import type { Session } from "next-auth";
import { EndatixApi } from "@/lib/endatix-api";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import type { Result } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { LEGAL_DOCUMENT_NAMES } from "../shared/legal-document-kind";
import { readLegalDraft } from "../shared/read-legal-draft.server";

export async function loadLegalDraft(
  session: Session,
  kind: LegalDocumentKind,
): Promise<Result<LegalDocumentDetail>> {
  const api = new EndatixApi(session.accessToken);
  return toResult(await readLegalDraft(api.legal, kind), {
    fallbackMessage: `Could not load the ${LEGAL_DOCUMENT_NAMES[kind]}.`,
    logMessage: "Reading a legal document failed.",
    loggerName: "legal.draft",
  });
}
