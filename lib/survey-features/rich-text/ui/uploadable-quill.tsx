import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject, type KeyboardEvent, type SyntheticEvent } from "react";
import ReactQuill from "react-quill-new";
import { X } from "lucide-react";
import { ImageUploadContext } from "./image-upload-context";
import { OpenImageSettings, inlineImage } from "./image-settings-target";
import { quillImageTarget } from "./quill-image-target";
import { FormattingToolbar } from "./formatting-toolbar";
import {
  bindImageTransfers,
  type ImageTransfer,
} from "./quill-image-transfers";

interface Props extends ReactQuill.ReactQuillProps {
  editorRef: RefObject<ReactQuill | null>;
  choiceLabel?: boolean;
}

type Editor = NonNullable<ReactQuill["editor"]>;

/** The live Quill instance; react-quill-new rebuilds it when `bounds` changes. */
function useEditor(editorRef: Props["editorRef"], bounds: Props["bounds"]) {
  const [editor, setEditor] = useState<Editor | null>(null);
  useLayoutEffect(() => {
    setEditor(editorRef.current?.getEditor() ?? null);
  }, [editorRef, bounds]);
  return editor;
}

function useTransfers(editor: Editor | null, choiceLabel = false) {
  const store = useContext(ImageUploadContext);
  const [jobs, setJobs] = useState<ImageTransfer[]>([]);
  useLayoutEffect(() => {
    if (!editor) return;
    return bindImageTransfers(editor, store ?? inlineImage, { publish: setJobs, choiceLabel });
  }, [store, choiceLabel, editor]);
  return jobs;
}

function useImageSettings(editor: Editor | null, { choiceLabel, readOnly }: Pick<Props, "choiceLabel" | "readOnly">) {
  const open = useContext(OpenImageSettings);
  const scope = choiceLabel ? "choice" : "field";
  useLayoutEffect(() => {
    if (!editor || !open || readOnly) return;
    const click = (event: MouseEvent) => {
      if (event.target instanceof HTMLImageElement) open(quillImageTarget(editor, event.target, scope));
    };
    editor.root.addEventListener("click", click);
    return () => editor.root.removeEventListener("click", click);
  }, [open, editor, scope, readOnly]);
  if (!editor || !open || readOnly) return;
  return () => open(toolbarImageTarget(editor, scope));
}

function toolbarImageTarget(editor: Editor, scope: "field" | "choice") {
  // Restore the insertion range and give the dialog a stable return-focus target.
  editor.focus({ preventScroll: true });
  return quillImageTarget(editor, undefined, scope);
}

/** Quill's Tab binding inserts a character; leave traversal to the browser. */
function leaveTabToBrowser(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key === "Tab") event.stopPropagation();
}

type Controls = RefObject<HTMLDivElement | null>;

const FOCUSABLE = "button, input, select, textarea, a[href], [contenteditable=true], [tabindex]";

/**
 * While open: Escape returns to the editor, and focus landing on, or a press on, anything outside
 * the controls closes. A blur to nowhere (a native picker, another window, a Safari button press)
 * moves focus to no element, so the toolbar stays open.
 */
function useDismiss(expanded: boolean, close: () => void, { editor, controls }: { editor: Editor | null; controls: Controls }) {
  useEffect(() => {
    const root = controls.current;
    if (!expanded || !root) return;
    const outside = ({ target }: Event) => {
      if (target instanceof Node && !root.contains(target)) close();
    };
    // A press on a control is left to its focusin; closing on its pointerdown would shift it away before the click.
    const pressedSpace = (event: Event) => {
      if (event.target instanceof Element && !event.target.closest(FOCUSABLE)) outside(event);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
      editor?.focus({ preventScroll: true });
    };
    document.addEventListener("focusin", outside);
    document.addEventListener("pointerdown", pressedSpace);
    root.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("focusin", outside);
      document.removeEventListener("pointerdown", pressedSpace);
      root.removeEventListener("keydown", escape, true);
    };
  }, [expanded, close, editor, controls]);
}

type OptionsProps = {
  editor: Editor | null;
  controls: Controls;
  openSettings?: () => void;
};

/** A press that moved focus first would close another field's toolbar and shift this toggle away before the click. */
function keepFocusUntilClick(event: SyntheticEvent) {
  event.preventDefault();
}

/**
 * Owns the open state, so opening and closing re-render only these controls. Re-rendering ReactQuill
 * re-applies its value (SurveyJS's unwrapped HTML never equals Quill's) and refocuses the editor.
 */
function FormattingOptions({ editor, controls, openSettings }: OptionsProps) {
  const [expanded, setExpanded] = useState(false);
  useDismiss(expanded, () => setExpanded(false), { editor, controls });
  const toolbarId = useId();
  return <div className={expanded ? "rich-text-formatting" : "rich-text-trigger"}>
    <button type="button" className="rich-text-format-toggle" title="Formatting options"
      aria-label="Formatting options" aria-expanded={expanded} aria-controls={expanded ? toolbarId : undefined}
      onMouseDown={keepFocusUntilClick} onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        setExpanded(!expanded);
      }}>{expanded ? <X size={14} aria-hidden /> : <u aria-hidden>A</u>}</button>
    {expanded && editor && <FormattingToolbar id={toolbarId} editor={editor} openSettings={openSettings} />}
  </div>;
}

export function UploadableQuill({ editorRef, choiceLabel, ...props }: Readonly<Props>) {
  const editor = useEditor(editorRef, props.bounds);
  const jobs = useTransfers(editor, choiceLabel);
  const openSettings = useImageSettings(editor, { choiceLabel, readOnly: props.readOnly });
  const controls = useRef<HTMLDivElement>(null);
  return (
    <div ref={controls} className="rich-text-controls" onKeyDownCapture={leaveTabToBrowser}>
      <ReactQuill {...props} theme="default" modules={editorModules} ref={editorRef} />
      {!props.readOnly && <FormattingOptions editor={editor} controls={controls} openSettings={openSettings} />}
      {jobs.map(({ id, retry, error, cancel }) => <TransferStatus key={id} retry={retry} error={error} cancel={cancel} />)}
    </div>
  );
}

const editorModules = { toolbar: false };

// Transfers are mutable; the React Compiler memoizes on props, so pass the fields, not the object.
type TransferStatusProps = Pick<ImageTransfer, "retry" | "error" | "cancel">;

function transferMessage({ retry, error }: Omit<TransferStatusProps, "cancel">) {
  if (!retry) return "Uploading image…";
  return error ? `Image upload failed: ${error}` : "Image upload failed.";
}

function TransferStatus({ retry, error, cancel }: Readonly<TransferStatusProps>) {
  return <output className="flex flex-wrap items-center gap-x-2 text-sm">
    <span>{transferMessage({ retry, error })}</span>
    {retry && <button className="underline" type="button" onClick={retry}>Retry</button>}
    <button className="underline" type="button" onClick={cancel}>Cancel</button>
  </output>;
}
