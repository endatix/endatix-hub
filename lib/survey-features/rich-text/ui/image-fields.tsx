import { useId, useState, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, ChevronDown, ChevronRight, InfoIcon, WrapText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { sizePreset, sizePresets, type Align, type Settings, type SizePreset } from "./image-settings-model";

type Change = (edit: Partial<Settings>) => void;
interface FieldProps { draft: Settings; change: Change }
interface Option<T extends string> { value: T; label: string; icon: ReactNode }

/** Icon-only choices as native radios; each keeps its name for screen readers and a tooltip. */
function IconSegmented<T extends string>({ name, value, options, pick }: Readonly<{ name: string; value: T; options: Option<T>[]; pick(value: T): void }>) {
  const group = useId();
  return <div role="radiogroup" aria-label={name} className="inline-flex gap-px overflow-hidden rounded-md border bg-border">
    {options.map(option => <label key={option.value} title={option.label} className={cn(
      "grid size-8 cursor-pointer place-items-center bg-background text-muted-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-inset",
      option.value === value && "bg-primary/10 text-primary")}>
      <input type="radio" className="sr-only" name={group} checked={option.value === value} onChange={() => pick(option.value)} />
      {option.icon}<span className="sr-only">{option.label}</span>
    </label>)}
  </div>;
}

function TextField({ label, value, set, placeholder, children }: Readonly<{ label: string; value: string; set(value: string): void; placeholder?: string; children?: ReactNode }>) {
  const id = useId();
  return <div className="grid min-w-0 gap-1.5">
    <Label htmlFor={id}>{label}</Label>
    <div className="flex">
      <Input id={id} placeholder={placeholder} value={value} onChange={e => set(e.target.value)} className={cn(children && "rounded-r-none")} />
      {children}
    </div>
  </div>;
}

type Preset = Exclude<SizePreset, "custom">;
const presetNames = Object.keys(sizePresets) as Preset[];
const presetLabel = (preset: Preset) => sizePresets[preset].width ? `${sizePresets[preset].label} · ${sizePresets[preset].width.replace("px", " px")}` : sizePresets[preset].label;

/** Presets fill Width; they are shortcuts to a value, not a mode, so the inputs always show what is stored. */
function SizePresets({ draft, change }: Readonly<FieldProps>) {
  const current = sizePreset(draft);
  const matched = current === "custom" ? "" : current;
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="outline" aria-label={`Size presets${matched ? `: ${sizePresets[matched].label}` : ""}`}
        className="-ml-px h-9 rounded-l-none px-2.5 font-normal shadow-none">
        <span className="max-w-20 truncate">{matched ? sizePresets[matched].label : "Presets"}</span><ChevronDown aria-hidden />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Sets the width</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={matched} onValueChange={value => change({ width: sizePresets[value as Preset].width, cap: "" })}>
        {presetNames.map(preset => <DropdownMenuRadioItem key={preset} value={preset}>{presetLabel(preset)}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}

function SizeFields({ draft, change }: Readonly<FieldProps>) {
  return <fieldset className="grid gap-1.5">
    <legend className="sr-only">Size</legend>
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
      <TextField label="Width" placeholder="Auto" value={draft.width} set={width => change({ width })}>
        <SizePresets draft={draft} change={change} />
      </TextField>
      <TextField label="Maximum width" placeholder="None" value={draft.cap} set={cap => change({ cap })} />
      <TextField label="Maximum height" placeholder="None" value={draft.maxHeight} set={maxHeight => change({ maxHeight })} />
    </div>
    <p className="text-xs text-muted-foreground">
      Pixels, or a CSS length such as 50%. Proportions are kept.
    </p>
  </fieldset>;
}

const alignOptions: Option<Align>[] = [
  { value: "inline", label: "Inline", icon: <WrapText aria-hidden className="size-4" /> },
  { value: "left", label: "Left", icon: <AlignLeft aria-hidden className="size-4" /> },
  { value: "center", label: "Centre", icon: <AlignCenter aria-hidden className="size-4" /> },
  { value: "right", label: "Right", icon: <AlignRight aria-hidden className="size-4" /> },
];

function PositionField({ draft, change }: Readonly<FieldProps>) {
  return <div className="flex items-center justify-between gap-3">
    <span className="text-sm font-medium">Position</span>
    <IconSegmented name="Position" value={draft.align} options={alignOptions} pick={align => change({ align })} />
  </div>;
}

const decorativeHelp = "For an image that adds nothing to the text, like a divider or an ornament. It is saved with empty alt text, so screen readers skip it instead of announcing it.";

/** Decorative means alt="": the label says what it is, the tooltip and description say what it does. */
function DecorativeToggle({ id, draft, change }: Readonly<FieldProps & { id: string }>) {
  return <div className="flex items-center gap-1.5">
    <Checkbox id={id} aria-describedby={`${id}-help`} checked={draft.decorative} onCheckedChange={on => change({ decorative: on === true })} />
    <Label htmlFor={id} className="font-normal">Decorative image</Label>
    <p id={`${id}-help`} className="sr-only">{decorativeHelp}</p>
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" aria-label="What is a decorative image?" className="grid size-6 place-items-center rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <InfoIcon aria-hidden className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-64">{decorativeHelp}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  </div>;
}

function AltField({ draft, change }: Readonly<FieldProps>) {
  const id = useId();
  const missing = !draft.decorative && !draft.alt?.trim();
  return <div className="grid gap-1.5">
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={`${id}-alt`}>Alt text</Label>
      <DecorativeToggle id={`${id}-decorative`} draft={draft} change={change} />
    </div>
    <Input id={`${id}-alt`} aria-describedby={missing ? `${id}-hint` : undefined} disabled={draft.decorative}
      placeholder={draft.decorative ? "Not needed: screen readers skip a decorative image" : "Trail map with the north entrance marked"}
      value={draft.alt ?? ""} onChange={e => change({ alt: e.target.value })} />
    {missing && <p id={`${id}-hint`} className="text-xs text-muted-foreground">Describe what matters, or mark the image decorative.</p>}
  </div>;
}

function LinkField({ draft, change }: Readonly<FieldProps>) {
  const id = useId();
  return <div className="grid gap-1.5">
    <div className="flex items-baseline gap-2">
      <Label htmlFor={id}>Link</Label>
      <span className="text-xs text-muted-foreground">Opens in a new tab</span>
    </div>
    <Input id={id} type="url" placeholder="https://" value={draft.link ?? ""} onChange={e => change({ link: e.target.value })} />
  </div>;
}

// Opens once for an image that has a class; after that only the author toggles it.
function Advanced({ draft, change }: Readonly<FieldProps>) {
  const [open, setOpen] = useState(() => Boolean(draft.cls));
  return <details className="group" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-muted-foreground">
      <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />Advanced
    </summary>
    <div className="mt-3 grid gap-1.5">
      <TextField label="CSS class" placeholder="For example rounded" value={draft.cls} set={cls => change({ cls })} />
      <p className="text-xs text-muted-foreground">Only has an effect when the form&apos;s theme defines the class.</p>
    </div>
  </details>;
}

interface ImageFieldsProps extends FieldProps { scope: "choice" | "field" }

/** Size, position, description and link, in the order authors decide them. */
export function ImageFields({ draft, change, scope }: Readonly<ImageFieldsProps>) {
  return <div className="grid gap-4">
    <SizeFields draft={draft} change={change} />
    {scope === "field" && <PositionField draft={draft} change={change} />}
    <AltField draft={draft} change={change} />
    {draft.link !== undefined && <LinkField draft={draft} change={change} />}
    <Advanced draft={draft} change={change} />
  </div>;
}
