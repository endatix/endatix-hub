import { useContext, useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PlusIcon, Trash2Icon, Undo2Icon } from "lucide-react";
import { ImageThumbnailPicker } from "./image-thumbnail-picker";
import { fileLabel, imageOption } from "./image-label";
import { ImageUploadContext, StoreImageError, type StoreImage } from "./image-upload-context";
import { imageDraft, inlineImage, type ImageTarget } from "./image-settings-target";
import { IMAGE_TYPES } from "./pasted-image-content";

type Settings = { alt: string | null; width: string; cap: string };

function settings(image: HTMLImageElement): Settings {
  return {
    alt: image.getAttribute("alt"),
    width: image.style.width || image.getAttribute("width") || "",
    cap: image.style.maxWidth.replace(/^min\(100%,\s*([^()\s]+)\s*\)$/, "$1"),
  };
}

function dimension(value: string) {
  const size = value.trim();
  return /^\d+(?:\.\d+)?$/.test(size) ? `${size}px` : size;
}

function applySettings(image: HTMLImageElement, draft: Settings) {
  const saved = settings(image);
  if (draft.alt !== null) image.alt = draft.alt;
  if (draft.width === saved.width && draft.cap === saved.cap) return image;
  if (draft.width !== saved.width) {
    image.removeAttribute("width");
    image.style.width = dimension(draft.width);
  }
  image.removeAttribute("height");
  if (draft.cap !== saved.cap || !saved.cap) {
    image.style.maxWidth = draft.cap ? `min(100%, ${dimension(draft.cap)})` : "100%";
  }
  image.style.height = "auto";
  return image;
}

function ImageFields({ draft, change }: Readonly<{ draft: Settings; change: (edit: Partial<Settings>) => void }>) {
  const id = useId();
  return <div className="grid gap-4">
    <div className="grid gap-2">
      <Label htmlFor={`${id}-alt`}>Alt text</Label>
      <Input id={`${id}-alt`} aria-describedby={`${id}-hint`} value={draft.alt ?? ""} onChange={e => change({ alt: e.target.value })} />
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">Describe what matters, for example “Trail map with the north entrance marked.” Leave blank for a decorative image.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-2"><Label htmlFor={`${id}-width`}>Width</Label><Input id={`${id}-width`} placeholder="Auto" value={draft.width} onChange={e => change({ width: e.target.value })} /></div>
      <div className="grid gap-2"><Label htmlFor={`${id}-cap`}>Maximum width</Label><Input id={`${id}-cap`} placeholder="No cap" value={draft.cap} onChange={e => change({ cap: e.target.value })} /></div>
    </div>
    <p className="text-sm text-muted-foreground">Enter pixels or a CSS length. Height adjusts automatically.</p>
  </div>;
}

function validSize(value: string, saved: string) {
  return value === saved || value === "" || /^(?:[1-9]\d*(?:\.\d+)?)(?:px|%|em|rem|vw)?$/.test(value);
}

function settingsChanged(draft: Settings, saved: Settings) {
  return draft.alt !== saved.alt || draft.width !== saved.width || draft.cap !== saved.cap;
}

interface EditorProps { target: ImageTarget; index: number; close(): void }

async function replaceSource(image: HTMLImageElement, store: StoreImage, file: File) {
  image.src = await store(file);
  image.removeAttribute("srcset");
  const label = fileLabel(file.name);
  if (label) image.dataset.imageLabel = label;
  else delete image.dataset.imageLabel;
}

function useApplyImage({target, index, close}: EditorProps) {
  const store = useContext(ImageUploadContext) ?? inlineImage;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const alive = useMounted();
  async function apply(draft: Settings | null, file?: File) {
    setBusy(true);
    const image = draft && applySettings(imageDraft(target, index), draft);
    try {
      if (file && image) await replaceSource(image, store, file);
      if (alive.current && !target.commit(index, image)) setError("The content changed. Close and reopen image settings.");
      else if (alive.current) close();
    } catch (error_) {
      if (alive.current) setError(storeFailureMessage(error_));
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return {apply, busy, error};
}

/** Only a StoreImageError carries a safe reason; any other failure shows the generic line. */
function storeFailureMessage(failure: unknown) {
  return failure instanceof StoreImageError ? failure.message : "Could not store the image. Apply again to retry.";
}

function useMounted() {
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  return alive;
}

interface Baseline { index: number; saved: Settings; hasSource: boolean }

/** Reads the selected image once per selection, so the draft holds only plain values. */
function baseline(target: ImageTarget, index: number): Baseline {
  const image = imageDraft(target, index);
  return { index, saved: settings(image), hasSource: Boolean(image.getAttribute("src")) };
}

function useImageDraft(target: ImageTarget) {
  const [{ index, saved, hasSource }, setBaseline] = useState(() => baseline(target, target.selected));
  const [edits, setEdits] = useState<Partial<Settings>>({});
  const change = (edit: Partial<Settings>) => setEdits(previous => ({...previous, ...edit}));
  const [file, setFile] = useState<File>();
  const suggestion = file && fileLabel(file.name);
  const draft = { ...saved, ...edits, alt: edits.alt ?? saved.alt ?? (suggestion || null) };
  const dirty = !!file || settingsChanged(draft, saved);
  const select = (next: number) => { setEdits({}); setFile(undefined); setBaseline(baseline(target, next)); };
  const valid = validSize(draft.width.trim(), saved.width) && validSize(draft.cap.trim(), saved.cap);
  const validFile = file ? IMAGE_TYPES.includes(file.type) : hasSource;
  return { draft, change, file, choose: setFile, valid, canApply: valid && validFile, dirty, index, select };
}

function ImageFileField({choose, index}: Readonly<{choose(file?: File): void; index: number}>) {
  const id = useId();
  return <div className="grid gap-2">
    <Label htmlFor={id}>{index < 0 ? "New image file" : "Replace image file"}</Label>
    <Input id={id} type="file" accept={IMAGE_TYPES.join(",")} onChange={e => choose(e.target.files?.[0])} />
  </div>;
}

function DraftEditor({target, close}: Readonly<Omit<EditorProps, "index">>) {
  const edit = useImageDraft(target);
  const { apply, busy, error } = useApplyImage({target, index: edit.index, close});
  const [removing, setRemoving] = useState(false);
  return <>
    <div className="grid min-h-0 gap-4 overflow-y-auto p-1">
      <fieldset className="grid min-w-0 gap-4" disabled={busy}>
        <ImageThumbnailPicker target={target} index={edit.index} select={edit.select} locked={edit.dirty || busy || removing} />
        {edit.index >= 0 && <SelectedImageActions label={imageOption(target.images[edit.index], edit.index)} staged={removing}
          disabled={edit.dirty} add={() => edit.select(-1)} toggle={() => setRemoving(!removing)} />}
        {!removing && <DraftFields edit={edit} hasImages={target.images.length > 0} />}
      </fieldset>
      {!edit.valid && <p className="text-sm text-destructive" role="alert">Enter a positive size, or leave the field blank.</p>}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
    <ImageActions close={close} busy={busy} enabled={removing || edit.canApply}
      apply={() => apply(removing ? null : edit.draft, edit.file)} />
  </>;
}

interface ActionProps { close(): void; apply(): void; busy: boolean; enabled: boolean }

function ImageActions({close, apply, busy, enabled}: Readonly<ActionProps>) {
  return <DialogFooter>
    <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
    <Button type="button" disabled={busy || !enabled} onClick={apply}>{busy ? "Applying…" : "Apply"}</Button>
  </DialogFooter>;
}

function DraftFields({edit, hasImages}: Readonly<{edit: ReturnType<typeof useImageDraft>; hasImages: boolean}>) {
  return <>
    {edit.dirty && hasImages && <output className="block text-sm text-muted-foreground">Apply or cancel these changes before editing another image.</output>}
    <ImageFileField key={edit.index} choose={edit.choose} index={edit.index} />
    <ImageFields draft={edit.draft} change={edit.change} />
  </>;
}

interface SelectedImageActionProps { label: string; staged: boolean; disabled: boolean; add(): void; toggle(): void }

function SelectedImageActions({ label, staged, disabled, add, toggle }: Readonly<SelectedImageActionProps>) {
  const removeLabel = "Remove selected image from this field";
  return <div className="grid gap-2">
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" disabled={disabled || staged} onClick={add}><PlusIcon aria-hidden />Add image</Button>
      <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={toggle}
        aria-label={staged ? undefined : removeLabel} title={staged ? undefined : removeLabel}>
        {staged ? <><Undo2Icon aria-hidden />Keep image</> : <><Trash2Icon aria-hidden />Remove</>}
      </Button>
    </div>
    {staged && <output className="block break-words text-sm text-muted-foreground">
      Apply to remove “{label}” from this field. The stored file is kept.
    </output>}
  </div>;
}

interface DialogProps { target: ImageTarget; close(): void; PreviewDisplay: ComponentType<{children: ReactNode}> }

export function ImageSettingsDialog({ target, close, PreviewDisplay }: Readonly<DialogProps>) {
  const [opener] = useState(() => document.activeElement);
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden" onOpenAutoFocus={focusApply} onCloseAutoFocus={event => {
      event.preventDefault();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll:true});
    }}>
      <DialogHeader>
        <DialogTitle>{target.scope === "choice" ? "Choice image settings" : "Image settings"}</DialogTitle>
        <DialogDescription>Apply your changes to see the image in your survey.</DialogDescription>
      </DialogHeader>
      <PreviewDisplay><DraftEditor target={target} close={close} /></PreviewDisplay>
    </DialogContent>
  </Dialog>;
}

function focusApply(event: Event) {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  const apply = event.currentTarget.querySelector<HTMLButtonElement>('button[data-variant="default"]:enabled');
  if (!apply) return;
  event.preventDefault();
  apply.focus();
}
