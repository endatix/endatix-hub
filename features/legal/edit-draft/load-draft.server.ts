import type { Session } from "next-auth";
import { EndatixApi } from "@/lib/endatix-api";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import type { Result } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { LEGAL_DOCUMENT_NAMES } from "../shared/legal-document-kind";

/**
 * The document as the editor shows it. Publishing clears the draft, so with none the text to edit is the
 * published one.
 */
export async function readLegalDraft(
  legal: EndatixApi["legal"],
  kind: LegalDocumentKind,
): Promise<ApiResult<LegalDocumentDetail>> {
  const read = await legal.getDocument(kind);
  if (!read.success) return read;
  const { draftMarkdown, publishedNumber } = read.data;
  if (draftMarkdown !== null || !publishedNumber) return read;

  const published = await legal.getVersion(kind, publishedNumber);
  if (!published.success) return published;
  return ApiResult.success({
    ...read.data,
    draftMarkdown: published.data.markdown,
  });
}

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
