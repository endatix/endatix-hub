import { useContext, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ImageStrip } from "./image-thumbnail-picker";
import { ImageFields } from "./image-fields";
import { AddDropZone, ChosenFile, DropOverlay, useDropZone, useFilePicker, useObjectUrl } from "./image-file-drop";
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
  const change = (edit: Partial<Settings>) => setEdits(previous => ({...previous, ...edit}));
  const [file, choose] = useState<File>();
  const suggestion = file && fileLabel(file.name);
  const draft = { ...saved, ...edits, alt: edits.alt ?? saved.alt ?? (suggestion || null) };
  const dirty = !!file || settingsChanged(draft, saved);
  const select = (next: number) => { setEdits({}); choose(undefined); setIndex(next); };
  const problem = draftProblem(draft, saved);
  const validFile = file ? file.type.startsWith("image/") : Boolean(image.getAttribute("src"));
  return { image: applySettings(image, draft), draft, change, file, choose, problem, canApply: !problem && validFile, dirty, index, select };
}

type Draft = ReturnType<typeof useImageDraft>;

function FileRow({ edit, browse }: Readonly<{ edit: Draft; browse(): void }>) {
  const adding = edit.index < 0;
  if (edit.file) return <ChosenFile file={edit.file} adding={adding} browse={browse} keep={() => edit.choose(undefined)} />;
  return adding ? <AddDropZone browse={browse} /> : null;
}

function DraftStatus({ edit, target, label, removing }: Readonly<{ edit: Draft; target: ImageTarget; label: string; removing: boolean }>) {
  if (removing) return <p role="status" className="break-words text-sm text-muted-foreground">Apply to remove “{label}” from this field. The stored file is kept.</p>;
  if (edit.dirty && target.images.length > 1) return <p role="status" className="text-xs text-muted-foreground">Apply or cancel these changes to switch images.</p>;
  return null;
}

// File picking for the draft: one hidden input, a drop anywhere on the body, and the chosen file's preview.
function useDraftFile(edit: Draft, removing: boolean, busy: boolean) {
  const adding = edit.index < 0;
  const picker = useFilePicker(edit.choose, adding);
  const { over, zone } = useDropZone(edit.choose);
  const preview = useObjectUrl(edit.file);
  return { picker, over, zone: removing || busy ? {} : zone, preview, adding };
}

interface BodyProps { edit: Draft; target: ImageTarget; busy: boolean; removing: boolean; toggleRemove(): void; files: ReturnType<typeof useDraftFile> }

function DraftBody({ edit, target, busy, removing, toggleRemove, files }: Readonly<BodyProps>) {
  const label = files.adding ? "" : imageOption(target.images[edit.index], edit.index);
  return <fieldset className="grid min-w-0 gap-3" disabled={busy}>
    <ImageStrip target={target} index={edit.index} select={edit.select} preview={files.preview} locked={edit.dirty || busy || removing}
      adding={files.adding} dirty={edit.dirty} staged={removing} add={() => edit.select(-1)} replace={files.picker.browse} toggleRemove={toggleRemove} />
    <DraftStatus edit={edit} target={target} label={label} removing={removing} />
    {!removing && <FileRow edit={edit} browse={files.picker.browse} />}
    {!removing && <ImageFields draft={edit.draft} change={edit.change} scope={target.scope} />}
  </fieldset>;
}

function DraftEditor({target, close}: Readonly<Omit<EditorProps, "index">>) {
  const edit = useImageDraft(target);
  const { apply, busy, error } = useApplyImage({target, index: edit.index, close});
  const [removing, setRemoving] = useState(false);
  const files = useDraftFile(edit, removing, busy);
  return <>
    <div className="relative grid min-h-0 gap-4 overflow-y-auto p-1" {...files.zone}>
      <DraftBody edit={edit} target={target} busy={busy} removing={removing} toggleRemove={() => setRemoving(!removing)} files={files} />
      {files.picker.input}
      {edit.problem && <p className="text-sm text-destructive" role="alert">{edit.problem}</p>}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      {files.over && <DropOverlay adding={files.adding} />}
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

interface DialogProps { target: ImageTarget; close(): void; PreviewDisplay: ComponentType<{children: ReactNode}> }

export function ImageSettingsDialog({ target, close, PreviewDisplay }: Readonly<DialogProps>) {
  const [opener] = useState(() => document.activeElement);
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-lg" onOpenAutoFocus={focusApply} onCloseAutoFocus={event => {
      event.preventDefault();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll:true});
    }}>
      <DialogHeader>
        <DialogTitle>{target.scope === "choice" ? "Choice image settings" : "Image settings"}</DialogTitle>
        <DialogDescription>Changes show in the field when you apply them.</DialogDescription>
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
