import "server-only";

import { EndatixApi } from "@/lib/endatix-api";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";

/**
 * The document as the editor shows it. Publishing clears the draft, so with none the text to edit is the
 * published one.
 */
export async function withPublishedText(
  legal: EndatixApi["legal"],
  document: LegalDocumentDetail,
): Promise<ApiResult<LegalDocumentDetail>> {
  const { kind, draftMarkdown, publishedNumber } = document;
  if (draftMarkdown !== null || !publishedNumber) {
    return ApiResult.success(document);
  }

  const published = await legal.getVersion(kind, publishedNumber);
  if (!published.success) return published;
  return ApiResult.success({
    ...document,
    draftMarkdown: published.data.markdown,
  });
}

export async function readLegalDraft(
  legal: EndatixApi["legal"],
  kind: LegalDocumentKind,
): Promise<ApiResult<LegalDocumentDetail>> {
  const read = await legal.getDocument(kind);
  return read.success ? withPublishedText(legal, read.data) : read;
}
