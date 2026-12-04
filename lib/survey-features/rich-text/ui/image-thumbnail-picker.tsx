import { ImageUpIcon, PlusIcon, Trash2Icon, Undo2Icon } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { imageOption } from "./image-label";
import type { ImageTarget } from "./image-settings-target";

const tile = "grid size-12 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed";
const chosen = "border-primary ring-2 ring-primary";

interface StripProps {
  target: ImageTarget;
  index: number;
  select(index: number): void;
  /** The chosen replacement's preview, shown in place of the selected image. */
  preview?: string;
  locked: boolean;
}

// The dialog's image list is fixed while it is open, so each node keeps one key.
const thumbnailKeys = new WeakMap<HTMLImageElement, string>();
function thumbnailKey(image: HTMLImageElement) {
  const known = thumbnailKeys.get(image);
  if (known) return known;
  const key = crypto.randomUUID();
  thumbnailKeys.set(image, key);
  return key;
}

function Tiles({ target, index, select, preview, locked }: Readonly<StripProps>) {
  return <RadioGroupPrimitive.Root className="flex flex-wrap gap-2" aria-label="Select an image to edit" orientation="horizontal"
    value={String(index)} disabled={locked} onValueChange={value => select(Number(value))}>
    {target.images.map((image, i) => {
      const name = imageOption(image, i);
      return <RadioGroupPrimitive.Item key={thumbnailKey(image)} value={String(i)} aria-label={name} title={name}
        className={cn(tile, "cursor-pointer data-[disabled]:data-[state=unchecked]:opacity-50 data-[state=checked]:border-primary data-[state=checked]:ring-2 data-[state=checked]:ring-primary")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- an authored storage URL that the rich-text image display resolves; next/image would bypass it. */}
        <img src={(i === index && preview) || image.getAttribute("src") || undefined} data-image-thumbnail="" alt="" className="size-full object-contain" />
      </RadioGroupPrimitive.Item>;
    })}
  </RadioGroupPrimitive.Root>;
}

interface ActionProps { adding: boolean; dirty: boolean; staged: boolean; add(): void; replace(): void; toggleRemove(): void }

function SelectedActions({ dirty, staged, replace, toggleRemove }: Readonly<Omit<ActionProps, "adding" | "add">>) {
  const removeLabel = "Remove selected image from this field";
  if (staged) return <Button type="button" variant="ghost" size="sm" onClick={toggleRemove}><Undo2Icon aria-hidden />Keep image</Button>;
  return <div className="flex gap-1">
    <Button type="button" variant="ghost" size="icon" aria-label="Replace image" title="Replace image (or drop a file)" onClick={replace}><ImageUpIcon aria-hidden /></Button>
    <Button type="button" variant="ghost" size="icon" aria-label={removeLabel} title={removeLabel} disabled={dirty} onClick={toggleRemove}><Trash2Icon aria-hidden /></Button>
  </div>;
}

/** Every image in the field as a thumbnail, an add tile, and actions on the selected one. */
export function ImageStrip(props: Readonly<StripProps & ActionProps>) {
  const { target, adding, dirty, staged, add } = props;
  if (!target.images.length) return null;
  return <div className="flex items-center gap-2">
    <Tiles {...props} />
    <button type="button" aria-label="Add image" title="Add image" aria-pressed={adding} disabled={dirty || staged}
      className={cn(tile, "cursor-pointer border-dashed bg-background text-muted-foreground hover:text-foreground disabled:opacity-50", adding && chosen)} onClick={add}>
      <PlusIcon aria-hidden className="size-5" />
    </button>
    {!adding && <div className="ml-auto"><SelectedActions {...props} /></div>}
  </div>;
}
