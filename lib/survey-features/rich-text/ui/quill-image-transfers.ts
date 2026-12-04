import { Delta, type default as Quill, type Range } from "quill";
import { StoreImageError, type StoreImage } from "./image-upload-context";
import { insertUploadedContent } from "./insert-uploaded-content";
import { acceptsImage, pastedImageContent } from "./pasted-image-content";
import { fileLabel } from "./image-label";
import { CHOICE_IMAGE_CAP } from "./image-settings-target";
import { ClipboardImageError } from "./clipboard-image-files";
import { toast } from "sonner";

export interface ImageTransfer {
  readonly id: string;
  cancel(): void;
  retry?: () => void;
  /** A known-safe reason the last attempt failed, while Retry is offered. */
  error?: string;
}

type LoadContent = (signal: AbortSignal) => Promise<Delta>;

class Transfer implements ImageTransfer {
  readonly id = crypto.randomUUID();
  private readonly controller = new AbortController();
  retry?: () => void;
  error?: string;
  constructor(private readonly changed: () => void) {}

  cancel = () => {
    this.controller.abort();
    this.retry?.();
  };

  async submit(editor: Quill, range: Range, load: LoadContent) {
    const signal = this.controller.signal;
    const loadWithRetry = async (): Promise<Delta> => {
      if (signal.aborted) return new Delta();
      try {
        return await load(signal);
      } catch (error) {
        await this.handleFailure(error);
        return loadWithRetry();
      }
    };
    await insertUploadedContent(editor, range, { signal, load: loadWithRetry });
  }

  private handleFailure(error: unknown) {
    if (this.controller.signal.aborted) return;
    if (error instanceof ClipboardImageError) {
      toast.error(error.message);
      this.cancel();
      return;
    }
    this.error = error instanceof StoreImageError ? error.message : undefined;
    return new Promise<void>((resolve) => {
      this.retry = () => {
        this.retry = undefined;
        this.error = undefined;
        this.changed();
        resolve();
      };
      this.changed();
    });
  }
}

type Publish = (jobs: ImageTransfer[]) => void;

interface TransferOptions { publish: Publish; choiceLabel?: boolean }

export function bindImageTransfers(editor: Quill, store: StoreImage, { publish, choiceLabel = false }: TransferOptions) {
  const active = new Set<Transfer>();
  const changed = () => publish([...active]);
  const start: Start = (range, load) => {
    const job = new Transfer(changed);
    active.add(job);
    changed();
    void job.submit(editor, range, load).finally(() => {
      active.delete(job);
      changed();
    });
  };
  const unbind = bindImageInputs(editor, store, choiceLabel ? insertChoiceImages(start) : start);
  return () => {
    unbind();
    active.forEach((job) => job.cancel());
  };
}

type Start = (range: Range, load: LoadContent) => void;

function insertChoiceImages(start: Start): Start {
  return (range, load) => start(range, async signal => sizeNewChoiceImages(await load(signal)));
}

function sizeNewChoiceImages(delta: Delta) {
  for (const op of delta.ops) {
    if (typeof op.insert !== "object" || !op.insert.image) continue;
    const attrs = op.attributes ?? {};
    if (!attrs.width && !attrs.height && !attrs.imageWidth && !attrs.imageCap && !attrs.imageHeight) {
      op.attributes = { ...attrs, imageCap: CHOICE_IMAGE_CAP, imageHeight: "auto" };
    }
  }
  return delta;
}

function bindImageInputs(editor: Quill, store: StoreImage, start: Start) {
  const original = editor.uploader.upload;
  editor.uploader.upload = (range, files) => {
    const images = Array.from(files).filter(file => acceptsImage(editor, file));
    if (!editor.isEnabled() || !images.length) return;
    start(range, fileContent(images, store));
  };
  const paste = (event: ClipboardEvent) => {
    if (!editor.isEnabled() || !event.clipboardData) return;
    const load = pastedImageContent(editor, event.clipboardData, store);
    if (!load) return;
    event.preventDefault();
    start(editor.getSelection(true), load);
  };
  editor.root.addEventListener("paste", paste, true);
  return () => {
    editor.root.removeEventListener("paste", paste, true);
    editor.uploader.upload = original;
  };
}

function fileContent(files: File[], store: StoreImage) {
  const uploaded = new Map<File, string>();
  return async (signal: AbortSignal) => {
    const content = new Delta();
    for (const file of files) {
      signal.throwIfAborted();
      const url = uploaded.get(file) ?? (await store(file)); // NOSONAR(typescript:S9382): one upload at a time, so storage is not hit all at once and Retry resumes at the failed file.
      uploaded.set(file, url);
      const alt = fileLabel(file.name);
      content.insert({ image: url }, alt ? { alt, imageLabel: alt } : undefined);
    }
    return content;
  };
}
