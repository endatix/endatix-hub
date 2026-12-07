"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useTheme } from "next-themes";
import type * as MonacoApi from "monaco-editor/editor";
import { TelemetryLogger } from "@/features/telemetry";
import {
  type Monaco,
  loadMonaco,
  monacoThemeName,
} from "@/lib/survey-features/json-editor/load-monaco";
import { JsonErrorAnnotation } from "../types";

const DEFAULT_STYLE: CSSProperties = {
  height: "250px",
  minHeight: "250px",
};

const MARKER_OWNER = "endatix-json-editor";
const EDITOR_PADDING_PX = 8;

type StandaloneEditor = MonacoApi.editor.IStandaloneCodeEditor;

interface JsonEditorProps {
  value: string;
  onChange: (value: string) => void;
  style?: CSSProperties;
  errors?: JsonErrorAnnotation[];
  activeError?: { row: number; column: number } | null;
  readOnly?: boolean;
  /** The editor grows with its content from this many lines... */
  minLines?: number;
  /** ...up to this many, then scrolls. */
  maxLines?: number;
  /** The height before the editor has loaded. */
  height?: string;
}

interface Loaded {
  monaco: Monaco;
  editor: StandaloneEditor;
}

/** Fits the editor to its content, between minLines and maxLines, as Ace did. */
function fitToContent(
  { monaco, editor }: Loaded,
  container: HTMLDivElement,
  lines: { minLines: number; maxLines: number },
) {
  const lineHeight = editor.getOption(monaco.editor.EditorOption.lineHeight);
  const fit = () => {
    const min = lines.minLines * lineHeight + EDITOR_PADDING_PX;
    const max = lines.maxLines * lineHeight + EDITOR_PADDING_PX;
    const height = Math.min(Math.max(editor.getContentHeight(), min), max);
    container.style.height = `${height}px`;
    container.style.minHeight = `${height}px`;
  };
  fit();
  return editor.onDidContentSizeChange(fit);
}

function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}

/** Creates the Monaco editor once, with the props it has when Monaco is ready. */
function useMonacoEditor(
  containerRef: React.RefObject<HTMLDivElement | null>,
  initial: React.RefObject<{ value: string; readOnly: boolean; theme: string }>,
  onChange: React.RefObject<(value: string) => void>,
  isSilent: React.RefObject<boolean>,
) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let editor: StandaloneEditor | null = null;
    let cancelled = false;
    loadMonaco()
      .then((monaco) => {
        const container = containerRef.current;
        if (cancelled || !container) return;
        const { value, readOnly, theme } = initial.current;
        editor = monaco.editor.create(container, {
          value,
          language: "json",
          theme,
          readOnly,
          automaticLayout: true,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          lineNumbers: "off",
          tabSize: 2,
          fontSize: 12,
          fontFamily:
            "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        });
        const created = editor;
        created.onDidChangeModelContent(() => {
          if (!isSilent.current) onChange.current(created.getValue());
        });
        setLoaded({ monaco, editor: created });
      })
      .catch((error: unknown) => {
        TelemetryLogger.error("Failed to load the JSON editor", error);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      editor?.dispose();
    };
  }, [containerRef, initial, onChange, isSilent]);

  return { loaded, failed };
}

export function JsonEditor({
  value,
  onChange,
  style,
  errors,
  activeError,
  readOnly = false,
  minLines = 10,
  maxLines = 20,
  height = "250px",
}: Readonly<JsonEditorProps>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isSilentRef = useRef(false);
  const { theme, resolvedTheme } = useTheme();
  const activeTheme = monacoThemeName(resolvedTheme ?? theme);
  const onChangeRef = useLatest(onChange);
  const initialRef = useLatest({ value: value ?? "", readOnly, theme: activeTheme });
  const { loaded, failed } = useMonacoEditor(
    containerRef,
    initialRef,
    onChangeRef,
    isSilentRef,
  );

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
    const model = loaded?.editor.getModel();
    if (!loaded || !model) return;
    const markers = (errors ?? []).map((error) => {
      const lineNumber = Math.min(error.row + 1, model.getLineCount());
      return {
        startLineNumber: lineNumber,
        startColumn: error.column + 1,
        endLineNumber: lineNumber,
        endColumn: model.getLineMaxColumn(lineNumber),
        message: error.text,
        severity:
          error.type === "warning"
            ? loaded.monaco.MarkerSeverity.Warning
            : loaded.monaco.MarkerSeverity.Error,
      };
    });
    loaded.monaco.editor.setModelMarkers(model, MARKER_OWNER, markers);
  }, [errors, loaded]);

  useEffect(() => {
    if (!loaded || !activeError) return;
    const position = {
      lineNumber: activeError.row + 1,
      column: activeError.column + 1,
    };
    loaded.editor.focus();
    loaded.editor.setPosition(position);
    loaded.editor.revealPositionInCenter(position);
  }, [activeError, loaded]);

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
        value={value}
        readOnly={readOnly}
        onChange={(event) => onChange(event.target.value)}
        style={{ ...DEFAULT_STYLE, height, minHeight: height, ...style }}
        className="w-full rounded-md border bg-background p-2 font-mono text-xs"
      />
    );
  }

  return (
    <div
      ref={containerRef}
      style={{ ...DEFAULT_STYLE, height, minHeight: height, ...style }}
      className="overflow-hidden rounded-md border"
    />
  );
}
