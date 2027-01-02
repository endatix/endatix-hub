import { readPublished } from "@/features/legal/shared/read-published.server";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import { ApiErrorType } from "@/lib/endatix-api/shared/api-result";
import { PublishedDocumentView } from "@/features/legal/ui/published-document-view";
import { notFound } from "next/navigation";
import { connection } from "next/server";

/** The current published version; 404 before the first publication. */
export async function PublishedPage({
  kind,
  title,
}: Readonly<{ kind: LegalDocumentKind; title: string }>) {
  // Read per request: a publication must show without a rebuild.
  await connection();
  const read = await readPublished(kind);
  if (!read.success && read.error.type === ApiErrorType.NotFoundError)
    notFound();
  return <PublishedDocumentView title={title} read={read} />;
}
