import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { LegalChange } from "@/lib/endatix-api/legal/types";

const CHANGES: ReadonlyArray<{
  value: LegalChange;
  label: string;
  hint: string;
}> = [
  {
    value: "minor",
    label: "Minor change",
    hint: "Wording, typos, layout. What users agree to stays the same.",
  },
  {
    value: "material",
    label: "Material change",
    hint: "Changes what users agree to.",
  },
];

export function ChangeKindField({
  value,
  onChange,
}: Readonly<{
  value: LegalChange | undefined;
  onChange: (value: LegalChange) => void;
}>) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        What kind of change is this?
      </legend>
      <RadioGroup
        value={value ?? ""}
        onValueChange={(next) => onChange(next as LegalChange)}
      >
        {CHANGES.map((change) => (
          <label key={change.value} className="flex gap-2 text-sm">
            <RadioGroupItem value={change.value} />
            <span>
              <span className="block font-medium">{change.label}</span>
              <span className="block text-muted-foreground">{change.hint}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

export function EffectiveDayField({
  value,
  days,
  hint,
  onChange,
}: Readonly<{
  value: string;
  days: { min: string; max: string };
  hint: string;
  onChange: (value: string) => void;
}>) {
  return (
    <div className="space-y-2 text-sm">
      <label className="block space-y-2 font-medium">
        <span>Takes effect</span>
        <Input
          type="date"
          value={value}
          min={days.min}
          max={days.max}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      <p className="text-muted-foreground">{hint}</p>
    </div>
  );
}
