import { Spinner } from "@/components/loaders/spinner";
import { Button } from "@/components/ui/button";

export function CheckingAccess() {
  return (
    <output className="flex items-center gap-2 text-sm text-muted-foreground">
      <Spinner size={16} /> Checking who can open this form…
    </output>
  );
}

export function AccessNotKnown({
  refusal = "We could not check who can open this form.",
  onCheckAgain,
}: Readonly<{ refusal?: string; onCheckAgain: () => void }>) {
  return (
    <p className="text-sm">
      {refusal}{" "}
      <Button variant="link" className="h-auto p-0" onClick={onCheckAgain}>
        Check again
      </Button>
    </p>
  );
}
