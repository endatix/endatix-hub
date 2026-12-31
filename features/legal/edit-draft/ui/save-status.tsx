import { Button } from "@/components/ui/button";
import type { DraftStatus } from "../draft-autosave";

const LABELS: Record<DraftStatus, string> = {
  saved: "Saved",
  unsaved: "Not saved yet",
  saving: "Saving…",
  blank: "Not saved: the draft can't be empty",
  failed: "Not saved",
  conflict: "Changed elsewhere",
};

interface SaveStatusProps {
  status: DraftStatus;
  message?: string;
  onRetry: () => void;
}

export function SaveStatus({
  status,
  message,
  onRetry,
}: Readonly<SaveStatusProps>) {
  const failed = status === "failed";
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <p role="status">
        {LABELS[status]}
        {failed && message ? `: ${message}` : ""}
      </p>
      {failed && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
