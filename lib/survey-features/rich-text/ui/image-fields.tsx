import { useId, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, ChevronRight, WrapText } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { sizePreset, sizePresets, type Align, type Settings, type SizePreset } from "./image-settings-model";

type Change = (edit: Partial<Settings>) => void;
interface FieldProps { draft: Settings; change: Change }
interface Option<T extends string> { value: T; label: string; icon?: ReactNode }

/** A row of mutually exclusive choices: native radios, styled as one segmented control. */
// Equal columns that divide the options evenly, so no empty cell is left over.
const columns: Record<number, string> = { 4: "grid-cols-2 sm:grid-cols-4", 6: "grid-cols-3" };

function Segmented<T extends string>({ name, value, options, pick }: Readonly<{ name: string; value: T; options: Option<T>[]; pick(value: T): void }>) {
  const group = useId();
  return <div role="radiogroup" aria-label={name} className={cn("grid gap-px overflow-hidden rounded-md border bg-border", columns[options.length])}>
    {options.map(option => <label key={option.value} className={cn(
      "flex cursor-pointer items-center justify-center gap-1.5 bg-background px-2.5 py-1.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-inset",
      option.value === value && "bg-primary/10 font-medium text-primary")}>
      <input type="radio" className="sr-only" name={group} checked={option.value === value} onChange={() => pick(option.value)} />
      {option.icon}{option.label}
    </label>)}
  </div>;
}

function Row({ label, hint, children }: Readonly<{ label: string; hint?: string; children: ReactNode }>) {
  return <div className="grid gap-2">
    <span className="text-sm font-medium">{label}</span>
    {children}
    {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
  </div>;
}

function TextField({ label, value, set, placeholder, type = "text" }: Readonly<{ label: string; value: string; set(value: string): void; placeholder?: string; type?: string }>) {
  const id = useId();
  return <div className="grid gap-2">
    <Label htmlFor={id}>{label}</Label>
    <Input id={id} type={type} placeholder={placeholder} value={value} onChange={e => set(e.target.value)} />
  </div>;
}

const sizeOptions: Option<SizePreset>[] = [
  ...Object.entries(sizePresets).map(([value, { label }]) => ({ value: value as SizePreset, label })),
  { value: "custom", label: "Custom" },
];

function SizeField({ draft, change, custom, setCustom }: Readonly<FieldProps & { custom: boolean; setCustom(on: boolean): void }>) {
  const preset = custom ? "custom" : sizePreset(draft);
  function pick(value: SizePreset) {
    setCustom(value === "custom");
    if (value !== "custom") change({ width: sizePresets[value].width, cap: "" });
  }
  return <Row label="Size" hint={preset === "custom" ? "Pixels, or a CSS length such as 50%. Proportions are kept." : "Small 160 · Medium 320 · Large 480 px wide, never wider than the form."}>
    <Segmented name="Size" value={preset} options={sizeOptions} pick={pick} />
    {preset === "custom" && <div className="grid gap-3 sm:grid-cols-2">
      <TextField label="Width" placeholder="Auto" value={draft.width} set={width => change({ width })} />
      <TextField label="Maximum width" placeholder="No cap" value={draft.cap} set={cap => change({ cap })} />
    </div>}
  </Row>;
}

const alignOptions: Option<Align>[] = [
  { value: "inline", label: "Inline", icon: <WrapText aria-hidden className="size-4" /> },
  { value: "left", label: "Left", icon: <AlignLeft aria-hidden className="size-4" /> },
  { value: "center", label: "Centre", icon: <AlignCenter aria-hidden className="size-4" /> },
  { value: "right", label: "Right", icon: <AlignRight aria-hidden className="size-4" /> },
];

function AltField({ draft, change }: Readonly<FieldProps>) {
  const id = useId();
  const missing = !draft.decorative && !draft.alt?.trim();
  return <div className="grid gap-2">
    <Label htmlFor={`${id}-alt`}>Alt text</Label>
    <Input id={`${id}-alt`} aria-describedby={`${id}-hint`} disabled={draft.decorative}
      placeholder="Trail map with the north entrance marked" value={draft.alt ?? ""} onChange={e => change({ alt: e.target.value })} />
    <p id={`${id}-hint`} className="text-sm text-muted-foreground">
      {missing ? "Describe what matters, or mark the image decorative." : "Screen readers read this in place of the image."}
    </p>
    <div className="flex items-center gap-2">
      <Checkbox id={`${id}-decorative`} checked={draft.decorative} onCheckedChange={on => change({ decorative: on === true })} />
      <Label htmlFor={`${id}-decorative`} className="font-normal">Decorative: screen readers skip it</Label>
    </div>
  </div>;
}

function Advanced({ draft, change }: Readonly<FieldProps>) {
  return <details className="group" open={Boolean(draft.cls) || undefined}>
    <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-muted-foreground">
      <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />Advanced
    </summary>
    <div className="mt-3 grid gap-2">
      <TextField label="CSS class" placeholder="For example rounded" value={draft.cls} set={cls => change({ cls })} />
      <p className="text-sm text-muted-foreground">Only has an effect when the form&apos;s theme defines the class.</p>
    </div>
  </details>;
}

interface ImageFieldsProps extends FieldProps { scope: "choice" | "field"; custom: boolean; setCustom(on: boolean): void }

/** Size, height, position, description and link, in the order authors decide them. */
export function ImageFields({ draft, change, scope, custom, setCustom }: Readonly<ImageFieldsProps>) {
  return <div className="grid gap-5">
    <SizeField draft={draft} change={change} custom={custom} setCustom={setCustom} />
    <div className="grid gap-2">
      <TextField label="Maximum height" placeholder="No limit" value={draft.maxHeight} set={maxHeight => change({ maxHeight })} />
      <p className="text-sm text-muted-foreground">Stops tall images, like screenshots, taking over a question.</p>
    </div>
    {scope === "field" && <Row label="Position">
      <Segmented name="Position" value={draft.align} options={alignOptions} pick={align => change({ align })} />
    </Row>}
    <AltField draft={draft} change={change} />
    {draft.link !== undefined && <div className="grid gap-2">
      <TextField label="Link" type="url" placeholder="https://" value={draft.link} set={link => change({ link })} />
      <p className="text-sm text-muted-foreground">Opens in a new tab when a respondent selects the image.</p>
    </div>}
    <Advanced draft={draft} change={change} />
  </div>;
}
