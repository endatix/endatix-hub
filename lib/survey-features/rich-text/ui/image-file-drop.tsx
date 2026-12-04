import { useEffect, useRef, useState, type DragEvent } from "react";
import { ImageUpIcon, Undo2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/utils/formatters";
import { IMAGE_TYPES } from "./pasted-image-content";

const MiB = 1024 * 1024;
const largeFile = MiB;

export function useObjectUrl(file?: File) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== "function") return setUrl(undefined);
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

/** "12 KB" below a megabyte, "1.2 MB" from there. */
const fileSize = (bytes: number) => formatBytes(bytes, bytes < MiB ? 0 : 1);

/** The pixel size of the image at url, read off-screen; undefined until it loads. */
function useNaturalSize(url?: string) {
  const [measured, setMeasured] = useState<{ url: string; size: [number, number] }>();
  useEffect(() => {
    if (!url) return;
    const probe = new Image();
    probe.onload = () => setMeasured({ url, size: [probe.naturalWidth, probe.naturalHeight] });
    probe.src = url;
    return () => { probe.onload = null; };
  }, [url]);
  return measured?.url === url ? measured?.size : undefined;
}

/** One hidden file input for the dialog; buttons open it, and a drop anywhere on the dialog fills it. */
export function useFilePicker(choose: (file?: File) => void, adding: boolean) {
  const ref = useRef<HTMLInputElement>(null);
  const input = <input ref={ref} type="file" accept={IMAGE_TYPES.join(",")} hidden aria-label={adding ? "New image file" : "Replace image file"}
    onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} />;
  return { input, browse: () => ref.current?.click() };
}

/** "PNG or JPEG": the image types the dialog takes, for messages. */
export const imageTypeNames = IMAGE_TYPES.map(type => type.replace("image/", "").toUpperCase()).join(" or ");

/** Claims a drag that carries files, so the browser does not open them; other drags pass. */
function claimFiles(event: DragEvent) {
  const data = event.dataTransfer;
  if (!Array.from(data.types ?? []).includes("Files") && !(data.files?.length > 0)) return false;
  event.preventDefault();
  return true;
}

/** The first image of a usable type, else the first file, so a refused one can be explained. */
function droppedFile(files: FileList) {
  return Array.from(files).find(f => IMAGE_TYPES.includes(f.type)) ?? files[0];
}

/**
 * A file drop target. Every file drag over it is claimed, so the browser never opens the file
 * in place of the designer; while not accepting, the drop is ignored.
 */
export function useDropZone(offer: (file: File) => void, accepting: boolean) {
  const [over, setOver] = useState(false);
  return {
    over: over && accepting,
    zone: {
      onDragOver(event: DragEvent) {
        if (!claimFiles(event)) return;
        if (!accepting) event.dataTransfer.dropEffect = "none";
        setOver(accepting);
      },
      onDragLeave(event: DragEvent) { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); },
      onDrop(event: DragEvent) {
        if (!claimFiles(event)) return;
        setOver(false);
        const dropped = droppedFile(event.dataTransfer.files);
        if (accepting && dropped) offer(dropped);
      },
    },
  };
}

/** Shown over the dialog only while a file is dragged onto it. */
export function DropOverlay({ adding }: Readonly<{ adding: boolean }>) {
  return <div aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-background/90 text-sm font-medium text-primary">
    {adding ? "Drop to add the image" : "Drop to replace the image"}
  </div>;
}

/** The only full drop target: shown when there is no image to edit yet. */
export function AddDropZone({ browse }: Readonly<{ browse(): void }>) {
  return <div className="flex items-center gap-3 rounded-lg border-2 border-dashed p-3">
    <ImageUpIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    <p className="min-w-0 flex-1 text-sm text-muted-foreground">Drop an image here, or browse for one.</p>
    <Button type="button" variant="outline" size="sm" onClick={browse}>Browse…</Button>
  </div>;
}

interface ChosenProps { file: File; preview?: string; adding: boolean; browse(): void; keep(): void }

/** One line for the chosen file: a preview, what it is, and how to change or drop it. */
export function ChosenFile({ file, preview, adding, browse, keep }: Readonly<ChosenProps>) {
  const size = useNaturalSize(preview);
  const facts = [size && `${size[0]} × ${size[1]} px`, fileSize(file.size)].filter(Boolean).join(" · ");
  return <div className="flex items-center gap-2 text-sm" aria-live="polite">
    {preview && <div aria-hidden data-image-preview="" className="size-12 shrink-0 rounded-md border bg-muted bg-contain bg-center bg-no-repeat"
      style={{ backgroundImage: `url("${preview}")` }} />}
    <p className="min-w-0 flex-1">
      <span className="text-muted-foreground">{adding ? "New: " : "Replacing with: "}</span>
      <span className="font-medium break-all">{file.name}</span>
      <span className="block text-xs text-muted-foreground">{facts}</span>
      {file.size > largeFile && <span className="block text-xs text-amber-700 dark:text-amber-400">Large file: respondents on mobile wait for it to load.</span>}
    </p>
    {adding
      ? <Button type="button" variant="ghost" size="sm" onClick={browse}>Change</Button>
      : <Button type="button" variant="ghost" size="sm" onClick={keep}><Undo2Icon aria-hidden />Keep current</Button>}
  </div>;
}
