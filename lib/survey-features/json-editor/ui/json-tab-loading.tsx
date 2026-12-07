import { Button } from "@/components/ui/button";

interface JsonTabLoadingProps {
  visible: boolean;
  onCancel: () => void;
}

/**
 * Covers the Creator while the JSON Editor tab waits for Monaco, so the author does not
 * edit a tab that is about to be left. Cancel stays on the current tab.
 */
export function JsonTabLoading({ visible, onCancel }: Readonly<JsonTabLoadingProps>) {
  if (!visible) return null;
  return (
    <div className="absolute inset-0 z-10 flex cursor-wait items-center justify-center bg-background/60">
      <div role="status" className="flex flex-col items-center gap-4">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="text-muted-foreground">Loading the JSON editor...</p>
        <Button variant="outline" size="sm" className="cursor-pointer" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
