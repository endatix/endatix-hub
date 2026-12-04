import { useCallback, useEffect, useEffectEvent, useRef, useState, type SyntheticEvent } from "react";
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
  function applyInPlace(name: string, value: string | boolean) {
    formatInPlace(editor, name, value);
  }
  return { formats, apply, applyInPlace };
}

/**
 * Formats the saved selection without taking focus back from wherever it went. Quill restores
 * its selection after a format, and Chromium still reports it at `focusin`, so put focus back.
 */
function formatInPlace(editor: Quill, name: string, value: string | boolean) {
  const range = editor.selection.savedRange;
  if (!range?.length || !editor.isEnabled() || !editor.root.isConnected) return;
  const away = document.activeElement;
  editor.formatText(range, name, value, "user");
  if (away instanceof HTMLElement && away !== document.activeElement) away.focus({ preventScroll: true });
}

type Formatting = ReturnType<typeof useFormatting>;

function MarkButtons({ formats, apply }: Readonly<Formatting>) {
  return <fieldset aria-label="Text style">{marks.map(({ name, label, Icon }) =>
    <button key={name} type="button" aria-label={label} title={label} onMouseDown={keepFocus}
      aria-pressed={Boolean(formats[name])} onClick={() => apply(name, !formats[name])}><Icon size={16} /></button>
  )}</fieldset>;
}

type ColorInputProps = {
  label: string;
  value: string;
  commit: (color: string) => void;
  commitInPlace: (color: string) => void;
};

/**
 * React's onChange on a colour input follows every drag tick (the native `input` event); one pick
 * should be one write, so commit on the native `change` the picker sends when it closes. A pick still
 * open when the toolbar closes (focus left for another field) is committed without refocusing.
 */
function ColorInput({ label, value, commit, commitInPlace }: Readonly<ColorInputProps>) {
  const input = useRef<HTMLInputElement>(null);
  const picked = useEffectEvent(commit);
  const left = useEffectEvent((color: string) => {
    if (color !== value) commitInPlace(color);
  });
  useEffect(() => {
    if (input.current) input.current.value = value;
  }, [value]);
  useEffect(() => input.current ? listenForPick(input.current, picked, left) : undefined, []);
  return <input ref={input} type="color" aria-label={label} defaultValue={value} />;
}

/** Commits on `change`; on teardown, hands a pick that saw `input` but no `change` to `left`. */
function listenForPick(element: HTMLInputElement, picked: (color: string) => void, left: (color: string) => void) {
  let pending = false;
  const tick = () => { pending = true; };
  const done = () => {
    pending = false;
    picked(element.value);
  };
  element.addEventListener("input", tick);
  element.addEventListener("change", done);
  return () => {
    element.removeEventListener("input", tick);
    element.removeEventListener("change", done);
    if (pending) left(element.value);
  };
}

function ColorControl({ formats, apply, applyInPlace, name }: Readonly<Formatting & { name: "color" | "background" }>) {
  const label = name === "color" ? "Text color" : "Highlight";
  const defaultColor = name === "color" ? "#000000" : "#ffffff";
  const value = formats[name];
  const Icon = name === "color" ? Baseline : Highlighter;
  return <fieldset aria-label={label}>
    <label className="rich-text-color" title={label}><Icon size={15} aria-hidden />
      <ColorInput label={label} value={typeof value === "string" ? value : defaultColor}
        commit={picked => apply(name, picked)} commitInPlace={picked => applyInPlace(name, picked)} /></label>
    {Boolean(value) && <button type="button" aria-label={`Reset ${label.toLowerCase()}`} title={`Reset ${label.toLowerCase()}`}
      onMouseDown={keepFocus} onClick={() => apply(name, false)}><RotateCcw size={14} /></button>}
  </fieldset>;
}

/**
 * A press on a formatting button keeps focus where it is: the editor keeps its selection, Safari does
 * not blur to nowhere, and another field's open toolbar does not close and shift the button away.
 */
export function keepFocus(event: SyntheticEvent) {
  event.preventDefault();
}

export function FormattingToolbar({ editor, id, openSettings }: Readonly<{ editor: Quill; id: string; openSettings?: () => void }>) {
  const formatting = useFormatting(editor);
  return <fieldset id={id} aria-label="Text formatting">
    <MarkButtons {...formatting} />
    <ColorControl {...formatting} name="color" />
    <ColorControl {...formatting} name="background" />
    {openSettings && <button type="button" aria-label="Image settings" title="Image settings" onMouseDown={keepFocus}
      onClick={openSettings}><ImagePlus size={16} /></button>}
  </fieldset>;
}
