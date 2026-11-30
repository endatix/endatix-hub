import { useEffect, useId, useState, type DragEvent } from "react";
import { ImageIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const largeFile = 1_000_000;

// An inline (data:) image's size is in its source; a stored one's is unknown here.
function sourceBytes(src: string) {
  const comma = src.indexOf(",");
  return src.startsWith("data:") && comma > 0 ? Math.floor((src.length - comma - 1) * 3 / 4) : undefined;
}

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

function Facts({ size, bytes }: Readonly<{ size?: [number, number]; bytes?: number }>) {
  const facts = [size && `${size[0]} × ${size[1]} px`, bytes !== undefined && fileSize(bytes)].filter(Boolean);
  return <div className="text-xs text-muted-foreground" aria-live="polite">
    {facts.join(" · ")}
    {bytes !== undefined && bytes > largeFile &&
      <p className="text-amber-700 dark:text-amber-400">Large file: respondents on mobile wait for it to load.</p>}
  </div>;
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

function Preview({ src, measured }: Readonly<{ src: string; measured(size: [number, number]): void }>) {
  return <div className="grid h-36 place-items-center overflow-hidden rounded-md bg-muted">
    {src
      ? <img src={src} alt="" className="max-h-full max-w-full object-contain" onLoad={e => measured([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} />
      : <ImageIcon aria-hidden className="size-8 text-muted-foreground" />}
  </div>;
}

interface DropProps { src: string; file?: File; index: number; choose(file?: File): void }

/** Preview of the image being edited, with a file input that also accepts a dropped file. */
export function ImageFileDrop({ src, file, index, choose }: Readonly<DropProps>) {
  const id = useId();
  const { over, ...zone } = useDropZone(choose);
  const [size, setSize] = useState<[number, number]>();
  const preview = useObjectUrl(file) ?? src;
  return <div className="grid content-start gap-2">
    <div {...zone} className={cn("grid gap-3 rounded-lg border-2 border-dashed p-3 transition-colors", over && "border-primary bg-primary/5")}>
      <Preview src={preview} measured={setSize} />
      <Label htmlFor={id}>{index < 0 ? "New image file" : "Replace image file"}</Label>
      <Input id={id} type="file" accept="image/*" onChange={e => choose(e.target.files?.[0])} />
      <p className="text-xs text-muted-foreground">Or drop an image here.</p>
    </div>
    <Facts size={preview ? size : undefined} bytes={file?.size ?? sourceBytes(src)} />
  </div>;
}
