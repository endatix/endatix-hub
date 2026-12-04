import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import type Quill from "quill";
import { Bold, Italic, Underline, Strikethrough, ImagePlus, RotateCcw, Baseline, Highlighter } from "lucide-react";

const marks = [
  { name: "bold", label: "Bold", Icon: Bold },
  { name: "italic", label: "Italic", Icon: Italic },
  { name: "underline", label: "Underline", Icon: Underline },
  { name: "strike", label: "Strikethrough", Icon: Strikethrough },
];

function useFormatting(editor: Quill) {
  const read = useCallback(() => editor.getFormat(editor.selection.savedRange), [editor]);
  const [formats, setFormats] = useState(read);
  useEffect(() => {
    const update = () => setFormats(read());
    editor.on("editor-change", update);
    return () => { editor.off("editor-change", update); };
  }, [editor, read]);
  function apply(name: string, value: string | boolean) {
    editor.focus({ preventScroll: true });
    editor.format(name, value, "user");
    setFormats(read());
  }
  return { formats, apply };
}

type Formatting = ReturnType<typeof useFormatting>;

function MarkButtons({ formats, apply }: Formatting) {
  return <span role="group" aria-label="Text style">{marks.map(({ name, label, Icon }) =>
    <button key={name} type="button" aria-label={label} title={label}
      aria-pressed={Boolean(formats[name])} onClick={() => apply(name, !formats[name])}><Icon size={16} /></button>
  )}</span>;
}

/**
 * React's onChange on a colour input follows every drag tick (the native `input` event); one pick
 * should be one write, so commit on the native `change` the picker sends when it closes.
 */
function ColorInput({ label, initial, commit }: { label: string; initial: string; commit: (color: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    const picked = () => commit(element.value);
    element.addEventListener("change", picked);
    return () => element.removeEventListener("change", picked);
  }, [commit]);
  return <input ref={input} type="color" aria-label={label} defaultValue={initial} />;
}

function ColorControl({ formats, apply, name }: Formatting & { name: "color" | "background" }) {
  const label = name === "color" ? "Text color" : "Highlight";
  const defaultColor = name === "color" ? "#000000" : "#ffffff";
  const value = formats[name];
  const Icon = name === "color" ? Baseline : Highlighter;
  return <span role="group" aria-label={label}>
    <label className="rich-text-color" title={label}><Icon size={15} aria-hidden />
      <ColorInput key={String(value)} label={label} initial={typeof value === "string" ? value : defaultColor}
        commit={picked => apply(name, picked)} /></label>
    {Boolean(value) && <button type="button" aria-label={`Reset ${label.toLowerCase()}`} title={`Reset ${label.toLowerCase()}`}
      onClick={() => apply(name, false)}><RotateCcw size={14} /></button>}
  </span>;
}

/** Pressing a command keeps focus and selection in the editor; Safari would otherwise blur to nowhere. */
function keepEditorFocus(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest("button")) event.preventDefault();
}

export function FormattingToolbar({ editor, id, openSettings }: { editor: Quill; id: string; openSettings?: () => void }) {
  const formatting = useFormatting(editor);
  return <div id={id} role="group" aria-label="Text formatting" className="rich-text-formatting-commands" onMouseDown={keepEditorFocus}>
    <MarkButtons {...formatting} />
    <ColorControl {...formatting} name="color" />
    <ColorControl {...formatting} name="background" />
    {openSettings && <button type="button" aria-label="Image settings" title="Image settings" onClick={openSettings}><ImagePlus size={16} /></button>}
  </div>;
}
