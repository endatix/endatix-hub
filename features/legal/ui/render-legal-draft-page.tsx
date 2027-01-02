import { notFound } from "next/navigation";
import { HubPageLoadError } from "@/components/error-handling/error-page";
import {
  PlatformAdminShell,
  readAssumeSession,
  requirePlatformAdmin,
} from "@/features/platform-admin/server";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";
import { Result } from "@/lib/result";
import { LEGAL_DOCUMENT_NAMES } from "@/features/legal/shared/legal-document-kind";
import { loadLegalDraft } from "@/features/legal/edit-draft/load-draft.server";
import { LegalDraftWorkspace } from "./legal-draft-workspace";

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
  const supportSession = readAssumeSession(session.accessToken) !== null;

  return (
    <PlatformAdminShell
      title={LEGAL_DOCUMENT_NAMES[kind]}
      description={DESCRIPTIONS[kind]}
    >
      <LegalDraftWorkspace
        key={kind}
        kind={kind}
        document={document.value}
        supportSession={supportSession}
      />
    </PlatformAdminShell>
  );
}
