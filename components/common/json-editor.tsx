"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useTheme } from "next-themes";
import type * as MonacoApi from "monaco-editor/editor";
import { useInitOnly } from "@/lib/utils/hooks";
import {
  type Monaco,
  loadMonaco,
} from "@/lib/monaco/load-monaco";
import { monacoThemeName } from "@/lib/monaco/monaco-theme";

const DEFAULT_STYLE: CSSProperties = {
  height: "250px",
  minHeight: "250px",
};

const EDITOR_PADDING_PX = 8;
// The container's 1px border, above and below: its height includes it (border-box).
const EDITOR_BORDER_PX = 2;

type StandaloneEditor = MonacoApi.editor.IStandaloneCodeEditor;

interface JsonEditorProps {
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
  /** The editor grows with its content from this many lines... */
  minLines?: number;
  /** ...up to this many, then scrolls. */
  maxLines?: number;
  /** The height before the editor has loaded. */
  height?: string;
  /** Monaco failed to load; the editor shows a plain text box instead. */
  onLoadFailed?: (error: unknown) => void;
}

interface Loaded {
  monaco: Monaco;
  editor: StandaloneEditor;
}

/** Fits the editor to its content, between minLines and maxLines. */
function fitToContent(
  { monaco, editor }: Loaded,
  container: HTMLDivElement,
  lines: { minLines: number; maxLines: number },
) {
  const lineHeight = editor.getOption(monaco.editor.EditorOption.lineHeight);
  const fit = () => {
    const min = lines.minLines * lineHeight + EDITOR_PADDING_PX;
    const max = lines.maxLines * lineHeight + EDITOR_PADDING_PX;
    const content = editor.getContentHeight() + EDITOR_BORDER_PX;
    const height = Math.min(Math.max(content, min), max);
    container.style.height = `${height}px`;
    container.style.minHeight = `${height}px`;
  };
  fit();
  return editor.onDidContentSizeChange(fit);
}

const EDITOR_OPTIONS = {
  language: "json",
  automaticLayout: true,
  // Hovers and suggestions escape the short, clipped editor box.
  fixedOverflowWidgets: true,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  // Short metadata objects wrap instead of scrolling sideways.
  wordWrap: "on",
  tabSize: 2,
  fontSize: 12,
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
} as const;

interface EditorRefs {
  container: React.RefObject<HTMLDivElement | null>;
  initial: React.RefObject<{ value: string; readOnly: boolean; theme: string }>;
  onChange: React.RefObject<(value: string) => void>;
  /** True while the component itself sets the text, which is not the author's edit. */
  isSilent: React.RefObject<boolean>;
  onLoadFailed: React.RefObject<((error: unknown) => void) | undefined>;
}

function createEditor(monaco: Monaco, container: HTMLDivElement, refs: EditorRefs) {
  const { value, readOnly, theme } = refs.initial.current;
  const editor = monaco.editor.create(container, { ...EDITOR_OPTIONS, value, readOnly, theme });
  editor.onDidChangeModelContent(() => {
    if (!refs.isSilent.current) refs.onChange.current(editor.getValue());
  });
  return editor;
}

/** Loads Monaco and creates the editor; returns the cleanup. */
function startEditor(refs: EditorRefs, onLoaded: (loaded: Loaded) => void, onFailed: () => void) {
  let editor: StandaloneEditor | undefined;
  let cancelled = false;
  loadMonaco()
    .then((monaco) => {
      if (cancelled || !refs.container.current) return;
      editor = createEditor(monaco, refs.container.current, refs);
      onLoaded({ monaco, editor });
    })
    .catch((error: unknown) => {
      refs.onLoadFailed.current?.(error);
      if (!cancelled) onFailed();
    });
  return () => {
    cancelled = true;
    editor?.dispose();
  };
}

/** Creates the Monaco editor once, with the props it has when Monaco is ready. */
function useMonacoEditor(refs: EditorRefs) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const { container, initial, onChange, isSilent, onLoadFailed } = refs;
  useEffect(
    () => startEditor({ container, initial, onChange, isSilent, onLoadFailed }, setLoaded, () => setFailed(true)),
    [container, initial, onChange, isSilent, onLoadFailed],
  );
  return { loaded, failed };
}

export function JsonEditor({
  value,
  onChange,
  readOnly = false,
  minLines = 10,
  maxLines = 20,
  height = "250px",
  onLoadFailed,
}: Readonly<JsonEditorProps>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isSilentRef = useRef(false);
  const { theme, resolvedTheme } = useTheme();
  const activeTheme = monacoThemeName(resolvedTheme ?? theme);
  const onChangeRef = useInitOnly(onChange);
  const initialRef = useInitOnly({ value, readOnly, theme: activeTheme });
  const onLoadFailedRef = useInitOnly(onLoadFailed);
  const { loaded, failed } = useMonacoEditor({
    container: containerRef,
    initial: initialRef,
    onChange: onChangeRef,
    isSilent: isSilentRef,
    onLoadFailed: onLoadFailedRef,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!loaded || !container) return;
    const subscription = fitToContent(loaded, container, { minLines, maxLines });
    return () => subscription.dispose();
  }, [loaded, minLines, maxLines]);

  useEffect(() => {
    // One theme for every editor on the page, taken from the Hub theme.
    loaded?.monaco.editor.setTheme(activeTheme);
  }, [activeTheme, loaded]);

  useEffect(() => {
    loaded?.editor.updateOptions({ readOnly });
  }, [readOnly, loaded]);

  useEffect(() => {
    if (!loaded) return;
    const { editor } = loaded;
    const incoming = value ?? "";
    if (incoming === editor.getValue()) return;
    // An external value (reset, file import): replace it, keeping the selection.
    isSilentRef.current = true;
    try {
      const selection = editor.getSelection();
      editor.setValue(incoming);
      if (selection) editor.setSelection(selection);
    } finally {
      isSilentRef.current = false;
    }
  }, [value, loaded]);

  if (failed) {
    return (
      <textarea
        aria-label="JSON"
        value={value ?? ""}
        readOnly={readOnly}
        onChange={(event) => onChange(event.target.value)}
        style={{ ...DEFAULT_STYLE, height, minHeight: height }}
        className="w-full rounded-md border bg-background p-2 font-mono text-xs"
      />
    );
  }

  return (
    <div
      ref={containerRef}
      style={{ ...DEFAULT_STYLE, height, minHeight: height }}
      className="overflow-hidden rounded-md border"
    />
  );
}
