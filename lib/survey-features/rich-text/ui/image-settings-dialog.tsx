import { useContext, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PlusIcon, Trash2Icon, Undo2Icon } from "lucide-react";
import { ImageThumbnailPicker } from "./image-thumbnail-picker";
import { ImageFields } from "./image-fields";
import { ImageFileDrop } from "./image-file-drop";
import { applySettings, draftProblem, readSettings, settingsChanged, type Settings } from "./image-settings-model";
import { fileLabel, imageOption } from "./image-label";
import { ImageUploadContext, type StoreImage } from "./image-upload-context";
import { imageDraft, inlineImage, type ImageTarget } from "./image-settings-target";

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
  async function apply(image: HTMLImageElement | null, file?: File) {
    setBusy(true);
    try {
      if (file && image) await replaceSource(image, store, file);
      if (!alive.current) return;
      if (target.commit(index, image)) close();
      else setError("The content changed. Close and reopen image settings.");
    } catch {
      if (alive.current) setError("Could not store the image. Apply again to retry.");
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return {apply, busy, error};
}

function useMounted() {
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  return alive;
}

function useImageDraft(target: ImageTarget) {
  const [index, setIndex] = useState(target.selected);
  const image = imageDraft(target, index);
  const saved = readSettings(image);
  const [edits, setEdits] = useState<Partial<Settings>>({});
  const [custom, setCustom] = useState(false);
  const change = (edit: Partial<Settings>) => setEdits(previous => ({...previous, ...edit}));
  const [file, choose] = useState<File>();
  const suggestion = file && fileLabel(file.name);
  const draft = { ...saved, ...edits, alt: edits.alt ?? saved.alt ?? (suggestion || null) };
  const dirty = !!file || settingsChanged(draft, saved);
  const select = (next: number) => { setEdits({}); setCustom(false); choose(undefined); setIndex(next); };
  const problem = draftProblem(draft, saved);
  const validFile = file ? file.type.startsWith("image/") : Boolean(image.getAttribute("src"));
  const src = image.getAttribute("src") ?? "";
  return { image: applySettings(image, draft), src, draft, change, custom, setCustom, file, choose, problem, canApply: !problem && validFile, dirty, index, select };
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
        {!removing && <DraftFields edit={edit} target={target} />}
      </fieldset>
      {edit.problem && <p className="text-sm text-destructive" role="alert">{edit.problem}</p>}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
    <ImageActions close={close} busy={busy} enabled={removing || edit.canApply}
      apply={() => apply(removing ? null : edit.image, edit.file)} />
  </>;
}

interface ActionProps { close(): void; apply(): void; busy: boolean; enabled: boolean }

function ImageActions({close, apply, busy, enabled}: Readonly<ActionProps>) {
  return <DialogFooter>
    <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
    <Button type="button" disabled={busy || !enabled} onClick={apply}>{busy ? "Applying…" : "Apply"}</Button>
  </DialogFooter>;
}

function DraftFields({edit, target}: Readonly<{edit: ReturnType<typeof useImageDraft>; target: ImageTarget}>) {
  return <>
    {edit.dirty && target.images.length > 0 && <p role="status" className="text-sm text-muted-foreground">Apply or cancel these changes before editing another image.</p>}
    <div className="grid gap-5 sm:grid-cols-[13rem_minmax(0,1fr)]">
      <ImageFileDrop key={edit.index} src={edit.src} file={edit.file} index={edit.index} choose={edit.choose} />
      <ImageFields draft={edit.draft} change={edit.change} scope={target.scope} custom={edit.custom} setCustom={edit.setCustom} />
    </div>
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
    {staged && <p role="status" className="break-words text-sm text-muted-foreground">
      Apply to remove “{label}” from this field. The stored file is kept.
    </p>}
  </div>;
}

interface DialogProps { target: ImageTarget; close(): void; PreviewDisplay: ComponentType<{children: ReactNode}> }

export function ImageSettingsDialog({ target, close, PreviewDisplay }: Readonly<DialogProps>) {
  const [opener] = useState(() => document.activeElement);
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-2xl" onOpenAutoFocus={focusApply} onCloseAutoFocus={event => {
      event.preventDefault();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll:true});
    }}>
      <DialogHeader>
        <DialogTitle>{target.scope === "choice" ? "Choice image settings" : "Image settings"}</DialogTitle>
        <DialogDescription>Size, place and describe the image. Changes show in the field when you apply them.</DialogDescription>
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
