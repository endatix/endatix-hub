import type { SurveyCreatorModel } from "survey-creator-core";
import { vi } from "vitest";
import type { Monaco } from "@/lib/monaco/load-monaco";
import { bindMonacoJsonTab } from "@/lib/survey-features/json-editor/monaco-json-tab";

/**
 * The slice of a Monaco standalone editor that Survey Creator's
 * MonacoJsonEditorModel and our JSON tab hook use. Real Monaco needs CSS
 * imports, workers and layout that jsdom lacks; content changes fire
 * synchronously, as Monaco's own setValue does.
 */
export class FakeMonacoEditor {
  private value = "";
  private readonly listeners = new Set<() => void>();
  private readonly model = {
    getEOL: () => "\n",
    dispose: () => {},
    getLineCount: () => this.value.split("\n").length,
    getLineMaxColumn: (line: number) =>
      (this.value.split("\n")[line - 1]?.length ?? 0) + 1,
  };

  getValue(): string {
    return this.value;
  }
  setValue(value: string): void {
    this.value = value;
    for (const listener of [...this.listeners]) listener();
  }
  getModel() {
    return this.model;
  }
  onDidChangeModelContent(listener: () => void) {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  }
  // Creator 3.3.1 keeps the view state across a tab switch.
  saveViewState(): unknown {
    return {};
  }
  restoreViewState(): void {}
  focus(): void {}
  setPosition(): void {}
  revealPositionInCenterIfOutsideViewport(): void {}
  dispose(): void {
    this.listeners.clear();
  }
}

/**
 * Sets window.monaco so `new SurveyCreatorModel()` picks the Monaco JSON tab.
 * Call in `beforeEach`, before the creator is constructed.
 */
export function stubMonaco() {
  const editors: FakeMonacoEditor[] = [];
  const created = new Set<(editor: FakeMonacoEditor) => void>();
  vi.stubGlobal("monaco", {
    MarkerSeverity: { Error: 8 },
    editor: {
      // Creator builds the text model itself (`createModel("", "json")`) and hands it to `create`;
      // from 3.4.0 it also sets the indentation on it with `updateOptions`.
      createModel: () => ({
        getEOL: () => "\n",
        dispose: () => {},
        updateOptions: () => {},
      }),
      create: () => {
        const editor = new FakeMonacoEditor();
        editors.push(editor);
        for (const listener of [...created]) listener(editor);
        return editor;
      },
      onDidCreateEditor: (listener: (editor: FakeMonacoEditor) => void) => {
        created.add(listener);
        return { dispose: () => created.delete(listener) };
      },
      setModelMarkers: vi.fn(),
    },
  });
  return {
    lastEditor: () => editors[editors.length - 1],
  };
}

/**
 * Gives a Creator the Hub's JSON tab, as the Designer does: Monaco when it is
 * stubbed, else the textarea. Call before the tab first opens.
 */
export function bindHubJsonTab(creator: SurveyCreatorModel) {
  const loaded = () => (globalThis as { monaco?: Monaco }).monaco;
  return bindMonacoJsonTab(creator, {
    loaded,
    load: () => Promise.reject(new Error("Monaco is not stubbed")),
    onLoadingChange: () => {},
    onLoadFailed: () => {},
  });
}
