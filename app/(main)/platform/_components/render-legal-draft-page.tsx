import { notFound } from "next/navigation";
import { HubPageLoadError } from "@/components/error-handling/error-page";
import { requirePlatformAdmin } from "@/features/platform-admin/server";
import { PlatformAdminShell } from "@/features/platform-admin/ui/platform-admin-shell";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";
import { Result } from "@/lib/result";
import { LEGAL_DOCUMENT_NAMES } from "@/features/legal/shared/legal-document-kind";
import { loadLegalDraft } from "@/features/legal/edit-draft/load-draft.server";
import { DraftEditor } from "@/features/legal/edit-draft/ui/draft-editor";

const DESCRIPTIONS: Record<LegalDocumentKind, string> = {
  terms: "Write the Terms every organization on this platform agrees to.",
  privacy: "Write the Privacy notice this platform shows its users.",
};

/** One legal document's page in the Admin area. */
export async function renderLegalDraftPage(kind: LegalDocumentKind) {
  const session = await requirePlatformAdmin();
  if (!(await termsAcceptanceEnabled())) notFound();
  const document = await loadLegalDraft(session, kind);
  if (Result.isError(document)) return <HubPageLoadError result={document} />;

  return (
    <PlatformAdminShell
      title={LEGAL_DOCUMENT_NAMES[kind]}
      description={DESCRIPTIONS[kind]}
    >
      <DraftEditor key={kind} kind={kind} document={document.value} />
    </PlatformAdminShell>
  );
}
