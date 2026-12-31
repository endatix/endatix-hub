import { Input } from "@/components/ui/input";

/** The word an admin types before a change that reaches every organization. */
export function ConfirmWordField({
  word,
  value,
  disabled,
  onChange,
}: Readonly<{
  word: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}>) {
  return (
    <label className="block space-y-2 text-sm">
      <span>
        Type <strong>{word}</strong> to confirm.
      </span>
      <Input
        value={value}
        disabled={disabled}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
