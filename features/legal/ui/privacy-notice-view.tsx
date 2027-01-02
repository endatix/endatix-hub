import type { ApiResult } from "@/lib/endatix-api";
import type { PublishedLegalDocument } from "@/lib/endatix-api/legal/types";
import { PublishedDocumentView } from "./published-document-view";

export function PrivacyNoticeView({
  read,
}: Readonly<{ read: ApiResult<PublishedLegalDocument> }>) {
  return <PublishedDocumentView title="Privacy notice" read={read} />;
}
