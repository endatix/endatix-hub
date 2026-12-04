import { useContext, useId, useLayoutEffect, useState, type RefObject, type KeyboardEvent, type FocusEvent } from "react";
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

function useFormattingOptions(editor: Editor | null) {
  const [expanded, setExpanded] = useState(false);
  const toolbarId = useId();
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    // Quill's Tab binding inserts a character; leave traversal to the browser.
    if (event.key === "Tab") event.stopPropagation();
    if (expanded && event.key === "Escape") {
      event.stopPropagation();
      setExpanded(false);
      editor?.focus({ preventScroll: true });
    }
  }
  return { expanded, setExpanded, toolbarId, navigate };
}

type OptionsProps = {
  editor: Editor | null;
  options: ReturnType<typeof useFormattingOptions>;
  openSettings?: () => void;
};

function FormattingOptions({ editor, options, openSettings }: OptionsProps) {
  const { expanded, setExpanded, toolbarId } = options;
  const label = expanded ? "Close formatting options" : "Formatting options";
  return <div role={expanded ? "toolbar" : undefined} aria-label={expanded ? "Text formatting" : undefined}
    className={expanded ? "rich-text-formatting" : "rich-text-trigger"}>
    <button type="button" className="rich-text-format-toggle" title={label}
      aria-label={label} aria-expanded={expanded} aria-controls={expanded ? toolbarId : undefined}
      onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        setExpanded(!expanded);
      }}>{expanded ? <X size={14} /> : <u>A</u>}</button>
    {expanded && editor && <FormattingToolbar id={toolbarId} editor={editor} openSettings={openSettings} />}
  </div>;
}

export function UploadableQuill({ editorRef, choiceLabel, ...props }: Readonly<Props>) {
  const editor = useEditor(editorRef, props.bounds);
  const jobs = useTransfers(editor, choiceLabel);
  const openSettings = useImageSettings(editor, { choiceLabel, readOnly: props.readOnly });
  const options = useFormattingOptions(editor);
  return (
    <div className="rich-text-controls" onKeyDownCapture={options.navigate}
      onBlur={event => { if (leftForElementOutside(event)) options.setExpanded(false); }}>
      <ReactQuill {...props} theme="default" modules={editorModules} ref={editorRef} />
      {!props.readOnly && <FormattingOptions editor={editor} options={options} openSettings={openSettings} />}
      {jobs.map(({ id, retry, error, cancel }) => <TransferStatus key={id} retry={retry} error={error} cancel={cancel} />)}
    </div>
  );
}

/** A blur to nowhere (a native picker, another window, a Safari button press) keeps the toolbar open. */
function leftForElementOutside({ currentTarget, relatedTarget }: FocusEvent<HTMLDivElement>) {
  return relatedTarget instanceof Node && !currentTarget.contains(relatedTarget);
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
