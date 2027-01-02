import type { ApiResult } from "@/lib/endatix-api";
import type { PublishedLegalDocument } from "@/lib/endatix-api/legal/types";
import { Result } from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import { LegalDocumentHeader } from "./legal-document-header";
import { LegalMarkdown } from "./legal-markdown";

interface PublishedDocumentViewProps {
  /** As it reads after "The ": "Privacy notice", "Terms of Use". */
  title: string;
  read: ApiResult<PublishedLegalDocument>;
}

export function PublishedDocumentView({
  title,
  read,
}: Readonly<PublishedDocumentViewProps>) {
  const unavailable = `The ${title} is temporarily unavailable. Try again.`;
  const published = toResult(read, {
    fallbackMessage: unavailable,
    logMessage: `Reading the ${title} failed.`,
    loggerName: "legal.published",
  });
  if (Result.isError(published))
    return <p className="text-muted-foreground">{unavailable}</p>;
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <LegalDocumentHeader title={title} {...published.value} />
      <LegalMarkdown text={published.value.markdown} />
    </div>
  );
}
