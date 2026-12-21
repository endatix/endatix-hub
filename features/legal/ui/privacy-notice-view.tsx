import type { ApiResult } from "@/lib/endatix-api";
import type { PublishedLegalDocument } from "@/lib/endatix-api/legal/types";
import { Result } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { LegalDocumentHeader } from "./legal-document-header";
import { LegalMarkdown } from "./legal-markdown";

const UNAVAILABLE = "The Privacy notice is temporarily unavailable. Try again.";

export function PrivacyNoticeView({
  read,
}: Readonly<{ read: ApiResult<PublishedLegalDocument> }>) {
  const privacy = toResult(read, {
    fallbackMessage: UNAVAILABLE,
    logMessage: "Reading the Privacy notice failed.",
    loggerName: "legal.privacy",
  });
  if (Result.isError(privacy))
    return <p className="text-muted-foreground">{UNAVAILABLE}</p>;
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <LegalDocumentHeader title="Privacy notice" {...privacy.value} />
      <LegalMarkdown text={privacy.value.markdown} />
    </div>
  );
}
