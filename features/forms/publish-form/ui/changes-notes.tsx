import { Button } from "@/components/ui/button";

export function ChangesNotLoaded({
  message,
  onReadAgain,
}: Readonly<{ message: string; onReadAgain: () => void }>) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
      <p role="alert">{message}</p>
      <Button variant="link" size="sm" onClick={onReadAgain}>
        Load again
      </Button>
    </div>
  );
}

export function OtherDraftNote() {
  return (
    <p>
      The draft was saved elsewhere since you opened it, so this list may not
      match what you publish.
    </p>
  );
}
