"use client";

import type { DraftState } from "@/features/legal/edit-draft/draft-autosave";
import { DraftEditor } from "@/features/legal/edit-draft/ui/draft-editor";
import { PublishButton } from "@/features/legal/publish-draft/ui/publish-button";
import { RequiredSwitch } from "@/features/legal/require-acceptance/ui/required-switch";
import { VersionHistory } from "@/features/legal/view-history/ui/version-history";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";

/** The API refuses both in a support session; drafts stay open to it. */
const NO_PUBLISH = "You can't publish in a support session.";
const NO_REQUIRED = "You can't change Required in a support session.";

/** A legal document's editor with everything else its page can do, one slice each. */
export function LegalDraftWorkspace({
  kind,
  document,
  supportSession,
}: Readonly<{
  kind: LegalDocumentKind;
  document: LegalDocumentDetail;
  supportSession: boolean;
}>) {
  return (
    <DraftEditor
      kind={kind}
      document={document}
      renderActions={(draft, state: DraftState) => (
        <>
          {kind === "terms" && (
            <RequiredSwitch
              draft={draft}
              document={state.document}
              disabledReason={supportSession ? NO_REQUIRED : undefined}
            />
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <VersionHistory
              kind={kind}
              draft={draft}
              document={state.document}
              disabled={state.status === "conflict"}
            />
            <PublishButton
              kind={kind}
              draft={draft}
              document={state.document}
              disabledReason={supportSession ? NO_PUBLISH : undefined}
            />
          </div>
        </>
      )}
    />
  );
}
