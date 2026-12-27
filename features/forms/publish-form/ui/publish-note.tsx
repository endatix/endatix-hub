import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const MAX_NOTE = 2000;

type PublishNoteProps = { note: string; onChange: (note: string) => void };

/** An optional line about the version that goes live. */
export function PublishNote({ note, onChange }: Readonly<PublishNoteProps>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Note (optional)</Label>
      <Textarea
        id={id}
        value={note}
        maxLength={MAX_NOTE}
        className="max-h-32"
        placeholder="What changed, in one line"
        // The API refuses a NUL, which pasted text can hold.
        onChange={(event) => onChange(event.target.value.replaceAll("\0", ""))}
      />
    </div>
  );
}
