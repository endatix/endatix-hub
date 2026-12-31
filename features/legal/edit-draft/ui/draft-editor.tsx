"use client";

import type {
  LegalDocumentDetail,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import { LEGAL_DOCUMENT_NAMES } from "../../shared/legal-document-kind";
import { ConflictBanner } from "./conflict-banner";
import { DraftPreview, MarkdownInput } from "./draft-panes";
import { DraftToolbar } from "./draft-toolbar";
import { useDraft } from "./use-draft";

interface DraftEditorProps {
  kind: LegalDocumentKind;
  document: LegalDocumentDetail;
}

export function DraftEditor({ kind, document }: Readonly<DraftEditorProps>) {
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
