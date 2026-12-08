// Imported only through loadMonaco()'s dynamic import, so Monaco stays in async chunks.
import * as monaco from "monaco-editor/editor";
import "monaco-editor/features/register.all";
import "monaco-editor/languages/features/json/register";
import { MONACO_THEME } from "./monaco-theme";

// Turbopack bundles `new Worker(new URL(...))`, so the workers come from the Hub's build.
(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    if (label === "json") {
      return new Worker(
        new URL("monaco-editor/languages/features/json/json.worker", import.meta.url),
        { type: "module" },
      );
    }
    return new Worker(
      new URL("monaco-editor/editor/editor.worker", import.meta.url),
      { type: "module" },
    );
  },
};

// The Hub's light and dark surfaces (globals.css --background, --foreground, --border).
monaco.editor.defineTheme(MONACO_THEME.light, {
  base: "vs",
  inherit: true,
  rules: [],
  colors: {
    "editor.background": "#ffffff",
    "editorGutter.background": "#ffffff",
  },
});
monaco.editor.defineTheme(MONACO_THEME.dark, {
  base: "vs-dark",
  inherit: true,
  rules: [],
  colors: {
    "editor.background": "#000f21",
    "editor.foreground": "#d7e6ff",
    "editorGutter.background": "#000f21",
    "editorLineNumber.foreground": "#4178b5",
    "editor.lineHighlightBackground": "#001a34",
    "editorWidget.background": "#001a34",
    "editorWidget.border": "#4178b5",
  },
});

export { monaco };
