import type { Editor, Range } from "@tiptap/core";
import { StoreImageError, type StoreImage } from "./image-upload-context";
import { insertUploadedContent } from "./insert-uploaded-content";
import { acceptsImage, pastedImageContent } from "./pasted-image-content";
import { fileLabel } from "./image-label";
import { CHOICE_IMAGE_CAP } from "./image-settings-target";
import { ClipboardImageError } from "./clipboard-image-files";
import { naturalSizeOf, recordNaturalSize } from "./natural-size";
import { toast } from "sonner";

export interface ImageTransfer {
  readonly id: string;
  cancel(): void;
  retry?: () => void;
  /** A known-safe reason the last attempt failed, while Retry is offered. */
  error?: string;
}

type LoadContent = (signal: AbortSignal) => Promise<HTMLTemplateElement>;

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

  async submit(editor: Editor, range: Range, load: LoadContent) {
    const signal = this.controller.signal;
    const loadWithRetry = async (): Promise<HTMLTemplateElement> => {
      if (signal.aborted) return document.createElement("template");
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

export function bindImageTransfers(editor: Editor, store: StoreImage, { publish, choiceLabel = false }: TransferOptions) {
  const queue = transferQueue(editor, publish);
  const unbind = bindImageInputs(editor, store, choiceLabel ? insertChoiceImages(queue.start) : queue.start);
  return () => {
    unbind();
    queue.cancel();
  };
}

function transferQueue(editor: Editor, publish: Publish) {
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
  return { start, cancel: () => active.forEach(job => job.cancel()) };
}

type Start = (range: Range, load: LoadContent) => void;

function insertChoiceImages(start: Start): Start {
  return (range, load) => start(range, async signal => sizeNewChoiceImages(await load(signal)));
}

function sizeNewChoiceImages(template: HTMLTemplateElement) {
  for (const image of template.content.querySelectorAll("img")) {
    if (!image.width && !image.height && !image.style.width && !image.style.maxWidth && !image.style.height) {
      image.style.maxWidth = CHOICE_IMAGE_CAP;
      image.style.height = "auto";
    }
  }
  return template;
}

function imageInputs(editor: Editor, store: StoreImage, start: Start) {
  const upload = (range: Range, files: ArrayLike<File>) => {
    const images = Array.from(files).filter(acceptsImage);
    if (!editor.isEditable || !images.length) return false;
    start(range, fileContent(images, store));
    return true;
  };
  const paste = (event: ClipboardEvent) => {
    if (!editor.isEditable || !event.clipboardData) return;
    const load = pastedImageContent(event.clipboardData, store);
    if (load) start(editor.state.selection, load);
    // A file paste without HTML is never text: an unsupported file is dropped, not its name.
    else if (event.clipboardData.getData("text/html") || !event.clipboardData.files.length) return;
    else upload(editor.state.selection, event.clipboardData.files);
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  return { upload, paste };
}

function bindImageInputs(editor: Editor, store: StoreImage, start: Start) {
  const { upload, paste } = imageInputs(editor, store, start);
  const drop = (event: DragEvent) => {
    if (!event.dataTransfer?.files.length || !editor.isEditable) return;
    // Cancel every file drop: an unsupported file would otherwise open in the browser, leaving the designer.
    event.preventDefault();
    event.stopImmediatePropagation();
    const pos = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
    if (pos !== undefined) upload({ from: pos, to: pos }, event.dataTransfer.files);
  };
  const root = editor.view.dom;
  root.addEventListener("paste", paste, true);
  root.addEventListener("drop", drop, true);
  return () => {
    root.removeEventListener("paste", paste, true);
    root.removeEventListener("drop", drop, true);
  };
}

function fileContent(files: File[], store: StoreImage) {
  const uploaded = new Map<File, [string, string | null]>();
  return async (signal: AbortSignal) => {
    const content = document.createElement("template");
    for (const file of files) {
      signal.throwIfAborted();
      const [url, size] = uploaded.get(file) ?? (await Promise.all([store(file), naturalSizeOf(file)])); // NOSONAR(typescript:S9382): one upload at a time, so storage is not hit all at once and Retry resumes at the failed file.
      uploaded.set(file, [url, size]);
      const alt = fileLabel(file.name);
      const image = document.createElement("img");
      image.src = url;
      recordNaturalSize(image, size);
      if (alt) { image.alt = alt; image.dataset.imageLabel = alt; }
      content.content.append(image);
    }
    return content;
  };
}
