"use client";

import type { ReactNode } from "react";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import type { DraftAutosave, DraftState } from "../draft-autosave";
import { LEGAL_DOCUMENT_NAMES } from "../../shared/legal-document-kind";
import { ConflictBanner } from "./conflict-banner";
import { DraftPreview, MarkdownInput } from "./draft-panes";
import { DraftToolbar } from "./draft-toolbar";
import { useDraft } from "./use-draft";

interface DraftEditorProps {
  kind: LegalDocumentKind;
  document: LegalDocumentDetail;
  /** What else can be done with this draft; the page composes it from the other slices. */
  renderActions?: (draft: DraftAutosave, state: DraftState) => ReactNode;
}

export function DraftEditor({
  kind,
  document,
  renderActions,
}: Readonly<DraftEditorProps>) {
  const { draft, state } = useDraft(document);
  const name = LEGAL_DOCUMENT_NAMES[kind];
  const { status, text } = state;

  return (
    <div className="space-y-4">
      {status === "conflict" && (
        <ConflictBanner
          documentName={name}
          theirs={state.document.draftMarkdown ?? ""}
          mine={text}
          onUseTheirs={() => draft.takeTheirs()}
          onKeepMine={() => draft.keepMine()}
        />
      )}
      <DraftToolbar draft={draft} state={state} />
      {renderActions && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {renderActions(draft, state)}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <MarkdownInput
          kind={kind}
          text={text}
          onChange={(value) => draft.edit(value)}
        />
        <DraftPreview title={name} text={text} />
      </div>
    </div>
  );
}
