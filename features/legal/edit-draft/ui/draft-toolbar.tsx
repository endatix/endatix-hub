import { Button } from "@/components/ui/button";
import type { DraftAutosave, DraftState } from "../draft-autosave";
import { DocumentStatus } from "./document-status";
import { SaveStatus } from "./save-status";

export function DraftToolbar({
  draft,
  state,
}: Readonly<{ draft: DraftAutosave; state: DraftState }>) {
  const { replacedText, text } = state;
  const canRestore = replacedText !== undefined && replacedText !== text;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="mr-auto">
        <DocumentStatus document={state.document} />
      </div>
      {canRestore && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => draft.edit(replacedText)}
        >
          Put my text back
        </Button>
      )}
      <SaveStatus
        status={state.status}
        message={state.message}
        onRetry={() => draft.retry()}
      />
    </div>
  );
}
