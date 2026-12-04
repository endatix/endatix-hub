import { useContext, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ImageStrip } from "./image-thumbnail-picker";
import { ImageFields } from "./image-fields";
import { AddDropZone, ChosenFile, DropOverlay, imageTypeNames, useDropZone, useFilePicker, useObjectUrl } from "./image-file-drop";
import { applySettings, draftProblem, readSettings, settingsChanged, type Settings } from "./image-settings-model";
import { fileLabel, imageOption } from "./image-label";
import { ImageUploadContext, StoreImageError, type StoreImage } from "./image-upload-context";
import { imageDraft, inlineImage, type ImageTarget } from "./image-settings-target";
import { IMAGE_TYPES } from "./pasted-image-content";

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
  return { index, saved: readSettings(image), hasSource: Boolean(image.getAttribute("src")) };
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
  const problem = draftProblem(draft, saved);
  const validFile = file ? IMAGE_TYPES.includes(file.type) : hasSource;
  return { draft, change, file, choose: setFile, problem, canApply: !problem && validFile, dirty, index, select };
}

type Draft = ReturnType<typeof useImageDraft>;

function FileRow({ edit, browse, preview }: Readonly<{ edit: Draft; browse(): void; preview?: string }>) {
  const adding = edit.index < 0;
  if (edit.file) return <ChosenFile file={edit.file} preview={preview} adding={adding} browse={browse} keep={() => edit.choose(undefined)} />;
  return adding ? <AddDropZone browse={browse} /> : null;
}

function DraftStatus({ edit, target, label, removing }: Readonly<{ edit: Draft; target: ImageTarget; label: string; removing: boolean }>) {
  if (removing) return <output className="block break-words text-sm text-muted-foreground">Apply to remove “{label}” from this field. The stored file is kept.</output>;
  if (edit.dirty && target.images.length > 1) return <output className="block text-xs text-muted-foreground">Apply or cancel these changes to switch images.</output>;
  return null;
}

// File picking for the draft: one hidden input, a drop anywhere on the dialog, and the chosen file's preview.
function useDraftFile(edit: Draft, removing: boolean, busy: boolean) {
  const adding = edit.index < 0;
  // A refusal lasts until the author moves on: selecting, staging a removal or changing the file clears it.
  const moment = [edit.index, removing, edit.file] as const;
  const [refusal, setRefusal] = useState<{ message: string; moment: typeof moment }>();
  if (refusal && refusal.moment.some((part, i) => part !== moment[i])) setRefusal(undefined);
  const offer = (file?: File) => {
    const usable = !file || IMAGE_TYPES.includes(file.type);
    setRefusal(usable ? undefined : { message: `Choose a ${imageTypeNames} image. Other file types can't be used.`, moment });
    if (usable) edit.choose(file);
  };
  const picker = useFilePicker(offer, adding);
  const { over, zone } = useDropZone(offer, !removing && !busy);
  const preview = useObjectUrl(edit.file);
  return { picker, over, zone, preview, adding, refused: refusal?.message ?? "" };
}

interface BodyProps { edit: Draft; target: ImageTarget; busy: boolean; removing: boolean; toggleRemove(): void; files: ReturnType<typeof useDraftFile> }

function DraftBody({ edit, target, busy, removing, toggleRemove, files }: Readonly<BodyProps>) {
  const label = files.adding ? "" : imageOption(target.images[edit.index], edit.index);
  return <fieldset className="grid min-w-0 gap-3" disabled={busy}>
    <ImageStrip target={target} index={edit.index} select={edit.select} preview={files.preview} locked={edit.dirty || busy || removing}
      adding={files.adding} dirty={edit.dirty} staged={removing} add={() => edit.select(-1)} replace={files.picker.browse} toggleRemove={toggleRemove} />
    <DraftStatus edit={edit} target={target} label={label} removing={removing} />
    {!removing && <FileRow edit={edit} browse={files.picker.browse} preview={files.preview} />}
    {!removing && <ImageFields key={edit.index} draft={edit.draft} change={edit.change} scope={target.scope} />}
  </fieldset>;
}

interface EditorShellProps extends Omit<EditorProps, "index"> { PreviewDisplay: ComponentType<{children: ReactNode}> }

/** Returns focus to what opened the dialog, if it is still on the page. */
function useRestoreFocus() {
  const [opener] = useState(() => document.activeElement);
  return (event: Event) => {
    event.preventDefault();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll:true});
  };
}

function Alerts({ messages }: Readonly<{ messages: string[] }>) {
  return messages.filter(Boolean).map(message => <p key={message} className="text-sm text-destructive" role="alert">{message}</p>);
}

function Heading({ scope }: Readonly<{ scope: ImageTarget["scope"] }>) {
  return <DialogHeader>
    <DialogTitle>{scope === "choice" ? "Choice image settings" : "Image settings"}</DialogTitle>
    <DialogDescription>Changes show in the field when you apply them.</DialogDescription>
  </DialogHeader>;
}

// The whole dialog content is the drop zone, so a file dropped on the header or footer is taken too.
function DraftEditor({target, close, PreviewDisplay}: Readonly<EditorShellProps>) {
  const restoreFocus = useRestoreFocus();
  const edit = useImageDraft(target);
  const { apply, busy, error } = useApplyImage({target, index: edit.index, close});
  const [removing, setRemoving] = useState(false);
  const files = useDraftFile(edit, removing, busy);
  return <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-lg" {...files.zone}
    onOpenAutoFocus={focusApply} onCloseAutoFocus={restoreFocus}>
    <Heading scope={target.scope} />
    <PreviewDisplay>
      <div className="grid min-h-0 gap-4 overflow-y-auto p-1">
        <DraftBody edit={edit} target={target} busy={busy} removing={removing} toggleRemove={() => setRemoving(!removing)} files={files} />
        {files.picker.input}
        <Alerts messages={[files.refused, edit.problem, error]} />
      </div>
      <ImageActions close={close} busy={busy} enabled={removing || edit.canApply} apply={() => apply(removing ? null : edit.draft, edit.file)} />
    </PreviewDisplay>
    {files.over && <DropOverlay adding={files.adding} />}
  </DialogContent>;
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
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DraftEditor target={target} close={close} PreviewDisplay={PreviewDisplay} />
  </Dialog>;
}

function focusApply(event: Event) {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  const apply = event.currentTarget.querySelector<HTMLButtonElement>('button[data-variant="default"]:enabled');
  if (!apply) return;
  event.preventDefault();
  apply.focus();
}
