import { useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import type { Editor } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { Baseline } from "lucide-react";
import { ImageUploadContext } from "./image-upload-context";
import { OpenImageSettings, inlineImage } from "./image-settings-target";
import { fieldImageTarget } from "./field-image-target";
import { FormattingToolbar, keepFocus } from "./formatting-toolbar";
import { bindImageTransfers, type ImageTransfer } from "./image-transfers";
import { createFieldEditor } from "./field-editor";
import { FieldSource, editableHtml } from "./field-source";

interface Props {
  value?: string;
  onChange?(html: string): void;
  readOnly?: boolean;
  choiceLabel?: boolean;
}

/** Creates the editor in the host element; read-only and editable fields are different editors. */
function useEditor(source: RefObject<FieldSource>, { readOnly, onChange }: Pick<Props, "readOnly" | "onChange">) {
  const host = useRef<HTMLDivElement>(null);
  const changed = useEffectEvent((html: string) => onChange?.(html));
  const [editor, setEditor] = useState<Editor>();
  useLayoutEffect(() => {
    if (!host.current) return;
    const field = createFieldEditor({
      element: host.current, editable: !readOnly, content: editableHtml(source.current.value),
      onUpdate: ({ editor, transaction }) => changed(source.current.update(editor, transaction)),
    });
    setEditor(field);
    return () => { field.destroy(); };
  }, [readOnly, source]);
  return { host, editor };
}

function useFieldEditor({ value = "", readOnly, onChange }: Props) {
  const source = useRef(new FieldSource(value));
  const { host, editor } = useEditor(source, { readOnly, onChange });
  // A value from outside (undo, a locale switch) replaces the content; the field's own echo does not.
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed || value === source.current.value) return;
    source.current = new FieldSource(value);
    editor.commands.setContent(editableHtml(value), { emitUpdate: false });
  }, [value, editor]);
  return { host, editor };
}

function useImageTransfers(editor?: Editor, choiceLabel = false) {
  const store = useContext(ImageUploadContext);
  const [jobs, setJobs] = useState<ImageTransfer[]>([]);
  useLayoutEffect(() => {
    if (!editor) return;
    return bindImageTransfers(editor, store ?? inlineImage, { publish: setJobs, choiceLabel });
  }, [editor, store, choiceLabel]);
  return jobs;
}

// A final Shift+Arrow selectionchange can arrive after Tab or pointer focus
// leaves the editing surface. Capture the browser selection before that move.
function rememberSelection(editor?: Editor) {
  if (!editor || !(editor.state.selection instanceof TextSelection)) return;
  const root = editor.view.dom;
  const selection = root.ownerDocument.getSelection();
  if (!selection?.anchorNode || !selection.focusNode ||
    !root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return;
  const anchor = editor.view.posAtDOM(selection.anchorNode, selection.anchorOffset);
  const head = editor.view.posAtDOM(selection.focusNode, selection.focusOffset);
  const range = TextSelection.between(editor.state.doc.resolve(anchor), editor.state.doc.resolve(head));
  if (!range.eq(editor.state.selection)) editor.view.dispatch(editor.state.tr.setSelection(range));
}

/** Tab leaves the field: the browser moves focus, and the selection is kept first. */
function leaveTabToBrowser(event: KeyboardEvent<HTMLDivElement>, editor?: Editor) {
  if (event.key !== "Tab") return;
  rememberSelection(editor);
  event.stopPropagation();
}

type Controls = RefObject<HTMLDivElement | null>;

/**
 * While open: Escape returns to the editor, and focus landing on, or a click on, anything outside
 * the controls closes. Closing on click, not press, keeps the row from collapsing under the pointer.
 * A blur to nowhere (a native picker, another window, a Safari button press) moves focus to no
 * element, so the toolbar stays open.
 */
function useDismiss(expanded: boolean, close: () => void, { editor, controls }: { editor?: Editor; controls: Controls }) {
  useEffect(() => {
    const root = controls.current;
    if (!expanded || !root) return;
    return listenForDismiss(root, {
      outside: () => close(),
      escape: () => {
        close();
        editor?.view.focus();
      },
    });
  }, [expanded, close, editor, controls]);
}

function listenForDismiss(root: HTMLElement, on: { outside: () => void; escape: () => void }) {
  const outside = ({ target }: Event) => {
    if (target instanceof Node && !root.contains(target)) on.outside();
  };
  const escape = (event: globalThis.KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    on.escape();
  };
  document.addEventListener("focusin", outside);
  document.addEventListener("click", outside, true);
  root.addEventListener("keydown", escape, true);
  return () => {
    document.removeEventListener("focusin", outside);
    document.removeEventListener("click", outside, true);
    root.removeEventListener("keydown", escape, true);
  };
}

function bindSettings(editor: Editor, scope: "choice" | "field", open: NonNullable<React.ContextType<typeof OpenImageSettings>>) {
  const root = editor.view.dom;
  const click = (event: MouseEvent) => {
    if (event.target instanceof HTMLImageElement && event.target.hasAttribute("src")) open(fieldImageTarget(editor, scope, event.target));
  };
  const key = (event: globalThis.KeyboardEvent) => {
    if (event.key !== "Enter") return;
    const image = selectedImage(editor);
    if (!image) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    open(fieldImageTarget(editor, scope, image));
  };
  root.addEventListener("click", click);
  root.addEventListener("keydown", key, true);
  return () => { root.removeEventListener("click", click); root.removeEventListener("keydown", key, true); };
}

function selectedImage(editor: Editor) {
  const selection = editor.state.selection;
  if (!(selection instanceof NodeSelection)) return;
  const node = editor.view.nodeDOM(selection.from);
  if (node instanceof Element) return node.querySelector<HTMLImageElement>("img[src]") ?? undefined;
}

function useSettings(editor: Editor | undefined, props: Readonly<Props>) {
  const open = useContext(OpenImageSettings);
  const scope = props.choiceLabel ? "choice" : "field";
  useLayoutEffect(() => {
    if (editor && !props.readOnly && open) return bindSettings(editor, scope, open);
  }, [editor, props.readOnly, scope, open]);
  if (!editor || props.readOnly || !open) return;
  return () => {
    editor.view.focus();
    open(fieldImageTarget(editor, scope, selectedImage(editor)));
  };
}

type OptionsProps = {
  editor?: Editor;
  controls: Controls;
  openSettings?: () => void;
};

// Disclosure, after Google Chat's composer: the toggle keeps its place, name and
// icon and shows a pressed state; the toolbar opens above the text. DOM order
// (surface → toggle → toolbar) keeps Tab → toggle → Enter → Tab → first command.
// The open state lives here, so opening and closing re-render only these controls.
function FormattingOptions({ editor, controls, openSettings }: Readonly<OptionsProps>) {
  const [expanded, setExpanded] = useState(false);
  useDismiss(expanded, () => setExpanded(false), { editor, controls });
  const id = useId();
  return <>
    <button type="button" className="rich-text-format-toggle" title="Formatting options"
      aria-label="Formatting options" aria-expanded={expanded} aria-controls={expanded ? id : undefined}
      onPointerDown={() => rememberSelection(editor)} onMouseDown={keepFocus}
      onClick={event => {
        if (expanded) editor?.view.focus();
        else event.currentTarget.focus({ preventScroll: true });
        setExpanded(!expanded);
      }}><Baseline size={18} aria-hidden /></button>
    {expanded && editor && <FormattingToolbar id={id} editor={editor} openSettings={openSettings} />}
  </>;
}

export function RichTextField(props: Readonly<Props>) {
  const { editor, host } = useFieldEditor(props);
  const jobs = useImageTransfers(editor, props.choiceLabel);
  const settings = useSettings(editor, props);
  const controls = useRef<HTMLDivElement>(null);
  return <div ref={controls} className="rich-text-controls" onKeyDownCapture={event => leaveTabToBrowser(event, editor)}>
    <div ref={host} className="rich-text-surface" />
    {!props.readOnly && <FormattingOptions editor={editor} controls={controls} openSettings={settings} />}
    {jobs.map(({ id, retry, error, cancel }) => <TransferStatus key={id} retry={retry} error={error} cancel={cancel} />)}
  </div>;
}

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
