import { Badge } from "@/components/ui/badge";
import type { LegalDocumentDetail } from "@/lib/endatix-api/legal/types";

function publicationLabel({ current }: LegalDocumentDetail): string {
  if (!current) return "Draft";
  const scheduled = Date.parse(current.effectiveAt) > Date.now();
  return `${scheduled ? "Scheduled" : "Published"} v${current.number}`;
}

export function DocumentStatus({
  document,
}: Readonly<{ document: LegalDocumentDetail }>) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="secondary">{publicationLabel(document)}</Badge>
      {document.hasUnpublishedChanges && (
        <Badge variant="outline">Unpublished changes</Badge>
      )}
    </div>
  );
}
