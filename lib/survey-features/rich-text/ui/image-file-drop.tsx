import { useEffect, useId, useState, type DragEvent } from "react";
import { ImageUpIcon, Undo2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const largeFile = 1_000_000;

function useObjectUrl(file?: File) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== "function") return setUrl(undefined);
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

function fileSize(bytes: number) {
  return bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
}

function useDropZone(choose: (file?: File) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    onDragOver(event: DragEvent) { event.preventDefault(); setOver(true); },
    onDragLeave() { setOver(false); },
    onDrop(event: DragEvent) {
      event.preventDefault();
      setOver(false);
      const dropped = Array.from(event.dataTransfer.files).find(f => f.type.startsWith("image/"));
      if (dropped) choose(dropped);
    },
  };
}

// The file input is visually hidden behind a button-styled label, so the zone reads
// as an action (drop or browse), never as an empty preview of the current image.
function BrowseLabel({ id, children }: Readonly<{ id: string; children: string }>) {
  return <Button asChild type="button" variant="outline" size="sm" className="cursor-pointer">
    <label htmlFor={id}>{children}</label>
  </Button>;
}

function ChosenFile({ file, id, keep }: Readonly<{ file: File; id: string; keep?: () => void }>) {
  const url = useObjectUrl(file);
  const [size, setSize] = useState<[number, number]>();
  const facts = [size && `${size[0]} × ${size[1]} px`, fileSize(file.size)].filter(Boolean).join(" · ");
  return <div className="flex flex-wrap items-center gap-3">
    {url && <img src={url} alt="" className="size-12 shrink-0 rounded bg-muted object-contain"
      onLoad={e => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} />}
    <div className="min-w-0 flex-1 text-sm" aria-live="polite">
      <p className="truncate font-medium">{file.name}</p>
      <p className="text-xs text-muted-foreground">{facts}</p>
      {file.size > largeFile && <p className="text-xs text-amber-700 dark:text-amber-400">Large file: respondents on mobile wait for it to load.</p>}
    </div>
    <div className="flex gap-2">
      <BrowseLabel id={id}>Choose another</BrowseLabel>
      {keep && <Button type="button" variant="ghost" size="sm" onClick={keep}><Undo2Icon aria-hidden />Keep current</Button>}
    </div>
  </div>;
}

function EmptyZone({ id, adding }: Readonly<{ id: string; adding: boolean }>) {
  return <div className="flex flex-wrap items-center gap-3">
    <ImageUpIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    <p className="min-w-0 flex-1 text-sm text-muted-foreground">
      {adding ? "Drop an image here, or browse for one." : "To replace this image, drop a file here or browse."}
    </p>
    <BrowseLabel id={id}>Browse…</BrowseLabel>
  </div>;
}

interface DropProps { file?: File; index: number; choose(file?: File): void }

/** Picks the file for a new image, or a replacement for the selected one, by browsing or dropping. */
export function ImageFileDrop({ file, index, choose }: Readonly<DropProps>) {
  const id = useId();
  const adding = index < 0;
  const { over, ...zone } = useDropZone(choose);
  return <div {...zone} className={cn("rounded-lg border p-3 transition-colors focus-within:ring-2 focus-within:ring-ring",
    file ? "border-solid" : "border-dashed border-2", over && "border-primary bg-primary/5")}>
    <input id={id} type="file" accept="image/*" className="sr-only" aria-label={adding ? "New image file" : "Replace image file"}
      onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} />
    {file ? <ChosenFile file={file} id={id} keep={adding ? undefined : () => choose(undefined)} /> : <EmptyZone id={id} adding={adding} />}
  </div>;
}
