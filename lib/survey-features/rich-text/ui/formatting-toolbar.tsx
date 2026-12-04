import { useCallback, useEffect, useEffectEvent, useRef, useState, type SyntheticEvent } from "react";
import type { ChainedCommands, Editor } from "@tiptap/core";
import { Bold, Italic, Underline, Strikethrough, ImagePlus, RotateCcw, Palette, Highlighter, RemoveFormatting } from "lucide-react";

type FormatName = "bold" | "italic" | "underline" | "strike" | "color" | "background" | "clear";

const marks = [
  { name: "bold", label: "Bold", Icon: Bold, keys: ["B"] },
  { name: "italic", label: "Italic", Icon: Italic, keys: ["I"] },
  { name: "underline", label: "Underline", Icon: Underline, keys: ["U"] },
  { name: "strike", label: "Strikethrough", Icon: Strikethrough, keys: ["Shift", "S"] },
] as const satisfies readonly { name: FormatName; label: string; Icon: typeof Bold; keys: readonly string[] }[];

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

// Tiptap binds these as Mod-…: the tooltip shows them, aria-keyshortcuts announces them.
function shortcut(keys: readonly string[]) {
  const mac = isMac();
  return {
    hint: (mac ? ["⌘", ...keys.map(k => k === "Shift" ? "⇧" : k)] : ["Ctrl", ...keys]).join(mac ? "" : "+"),
    aria: [mac ? "Meta" : "Control", ...keys].join("+"),
  };
}


/** Tiptap reports `rgb(r, g, b)`; a colour input needs `#rrggbb`. Other values pass through. */
function hexColor(color: string | undefined) {
  const channels = color && /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(color);
  if (!channels) return color;
  return `#${channels.slice(1).map(channel => Number(channel).toString(16).padStart(2, "0")).join("")}`;
}

function selectedFormats(editor: Editor): Record<string, string | boolean | undefined> {
  return {
    ...Object.fromEntries(marks.map(({ name }) => [name, editor.isActive(name)])),
    color: hexColor(editor.getAttributes("textStyle").color),
    background: hexColor(editor.getAttributes("textStyle").backgroundColor),
  };
}

function format(chain: ChainedCommands, name: FormatName, value: string | boolean) {
  if (name === "color") return typeof value === "string" ? chain.setColor(value) : chain.unsetColor();
  if (name === "background") return typeof value === "string" ? chain.setBackgroundColor(value) : chain.unsetBackgroundColor();
  if (name === "clear") return chain.unsetAllMarks();
  return chain.toggleMark(name);
}

function useFormatting(editor: Editor) {
  const read = useCallback(() => selectedFormats(editor), [editor]);
  const [formats, setFormats] = useState(read);
  useEffect(() => {
    const update = () => setFormats(read());
    editor.on("transaction", update);
    return () => { editor.off("transaction", update); };
  }, [editor, read]);
  function apply(name: FormatName, value: string | boolean) {
    format(editor.chain().focus(undefined, { scrollIntoView: false }), name, value).run();
  }
  function applyInPlace(name: FormatName, value: string | boolean) {
    formatInPlace(editor, name, value);
  }
  return { formats, apply, applyInPlace };
}

/** Formats the editor's selection without taking focus back from wherever it went. */
function formatInPlace(editor: Editor, name: FormatName, value: string | boolean) {
  if (editor.isDestroyed || !editor.isEditable || editor.state.selection.empty) return;
  const away = document.activeElement;
  format(editor.chain(), name, value).run();
  if (away instanceof HTMLElement && away !== document.activeElement) away.focus({ preventScroll: true });
}

type Formatting = ReturnType<typeof useFormatting>;

function MarkButtons({ formats, apply }: Readonly<Formatting>) {
  return <fieldset aria-label="Text style">{marks.map(({ name, label, Icon, keys }) => {
    const { hint, aria } = shortcut(keys);
    return <button key={name} type="button" aria-label={label} title={`${label} (${hint})`} aria-keyshortcuts={aria}
      onMouseDown={keepFocus} aria-pressed={Boolean(formats[name])}
      onClick={() => apply(name, !formats[name])}><Icon size={16} /></button>;
  })}
    <button type="button" aria-label="Clear formatting" title="Clear formatting" onMouseDown={keepFocus}
      onClick={() => apply("clear", true)}><RemoveFormatting size={16} /></button>
  </fieldset>;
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
  const Icon = name === "color" ? Palette : Highlighter;
  return <fieldset aria-label={label}>
    <label className="rich-text-color" title={label}><Icon size={15} aria-hidden />
      {typeof value === "string" && <span className="rich-text-swatch" style={{ background: value }} aria-hidden />}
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

type ToolbarProps = { editor: Editor; id: string; openSettings?: () => void };

export function FormattingToolbar({ editor, id, openSettings }: Readonly<ToolbarProps>) {
  const formatting = useFormatting(editor);
  return <fieldset id={id} aria-label="Text formatting" className="rich-text-formatting">
    <MarkButtons {...formatting} />
    <ColorControl {...formatting} name="color" />
    <ColorControl {...formatting} name="background" />
    {openSettings && <button type="button" aria-label="Image settings" title="Image settings" onMouseDown={keepFocus}
      onClick={openSettings}><ImagePlus size={16} /></button>}
  </fieldset>;
}
