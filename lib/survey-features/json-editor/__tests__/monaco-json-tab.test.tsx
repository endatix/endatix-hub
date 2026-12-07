import { renderHook } from "@testing-library/react";
import {
  type MonacoJsonEditorModel,
  SurveyCreatorModel,
  type TabJsonEditorBasePlugin,
} from "survey-creator-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubMonaco } from "@/test/stubs/monaco";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import type { Monaco } from "../load-monaco";
import { bindMonacoJsonTab } from "../monaco-json-tab";
import {
  HubMonacoJsonEditorModel,
  HubTextareaJsonEditorModel,
} from "../hub-json-editor-models";
import { useJsonEditor } from "../use-json-editor.hook";

beforeEach(stubResizeObserver);
afterEach(() => vi.unstubAllGlobals());

function deferred() {
  let resolve!: (monaco: Monaco) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Monaco>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup() {
  const load = deferred();
  const options = {
    loaded: () => (globalThis as { monaco?: Monaco }).monaco,
    load: vi.fn(() => load.promise),
    onLoadingChange: vi.fn(),
    onLoadFailed: vi.fn(),
  };
  const creator = new SurveyCreatorModel();
  const binding = bindMonacoJsonTab(creator, options);
  const finishLoad = async () => {
    stubMonaco();
    load.resolve((globalThis as unknown as { monaco: Monaco }).monaco);
    await vi.waitFor(() => expect(options.onLoadingChange).toHaveBeenLastCalledWith(false));
  };
  const failLoad = async () => {
    load.reject(new Error("chunk failed"));
    await vi.waitFor(() => expect(options.onLoadingChange).toHaveBeenLastCalledWith(false));
  };
  const jsonModel = () =>
    creator.getPlugin<TabJsonEditorBasePlugin>("json", false)?.model;
  const dispose = () => {
    binding.unbind();
    creator.dispose();
  };
  return { creator, options, binding, load, finishLoad, failLoad, jsonModel, dispose };
}

let view: ReturnType<typeof setup>;
afterEach(() => view.dispose());

describe("bindMonacoJsonTab", () => {
  it("builds the Creator without creating the JSON tab or starting a load", () => {
    // Arrange
    view = setup();
    const { result } = renderHook(() => useJsonEditor({}));

    // Act
    const unregister = result.current.registerJsonEditor(view.creator);

    // Assert
    expect(view.creator.getPlugin("json", false)).toBeUndefined();
    expect(view.creator.toolbar.actions.some((a) => a.id === "svc-json-import")).toBe(false);
    expect(view.options.load).not.toHaveBeenCalled();
    unregister();
  });

  it("opens Monaco at once when it loaded before the author opens the tab", () => {
    // Arrange
    stubMonaco();
    view = setup();

    // Act
    view.creator.activeTab = "json";

    // Assert
    expect(view.creator.activeTab).toBe("json");
    expect(view.jsonModel()).toBeInstanceOf(HubMonacoJsonEditorModel);
    expect(view.creator.activeTabMenuItem.componentContent).toBe("svc-tab-json-editor-monaco");
    expect(view.options.onLoadingChange).not.toHaveBeenCalled();
  });

  it("holds the JSON tab while Monaco loads, then opens it in Monaco", async () => {
    // Arrange
    view = setup();

    // Act
    view.creator.switchTab("json");

    // Assert: still on the Designer, loading, and no JSON plugin yet.
    expect(view.creator.activeTab).toBe("designer");
    expect(view.options.onLoadingChange).toHaveBeenLastCalledWith(true);
    expect(view.jsonModel()).toBeUndefined();

    await view.finishLoad();
    expect(view.creator.activeTab).toBe("json");
    expect(view.jsonModel()).toBeInstanceOf(HubMonacoJsonEditorModel);
  });

  it("starts one load when the tab is asked for twice, as the ?tab= restore does", async () => {
    // Arrange
    view = setup();

    // Act
    view.creator.activeTab = "json";
    view.creator.activeTab = "json";

    // Assert
    expect(view.options.load).toHaveBeenCalledTimes(1);
    await view.finishLoad();
    expect(view.creator.activeTab).toBe("json");
  });

  it("stays on the tab the author picked while Monaco loaded", async () => {
    // Arrange
    view = setup();
    view.creator.switchTab("json");

    // Act
    view.creator.switchTab("preview");
    await view.finishLoad();

    // Assert
    expect(view.creator.activeTab).toBe("preview");
    expect(view.options.onLoadingChange.mock.calls).toEqual([[true], [false]]);
  });

  it("stays on the current tab when the author cancels the wait", async () => {
    // Arrange
    view = setup();
    view.creator.switchTab("json");

    // Act
    view.binding.cancelWait();
    stubMonaco();
    view.load.resolve((globalThis as unknown as { monaco: Monaco }).monaco);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(view.creator.activeTab).toBe("designer");
    expect(view.options.onLoadingChange.mock.calls).toEqual([[true], [false]]);
  });

  it("opens Creator's textarea and reports the failure when Monaco cannot load", async () => {
    // Arrange
    view = setup();
    view.creator.switchTab("json");

    // Act
    await view.failLoad();

    // Assert
    expect(view.options.onLoadFailed).toHaveBeenCalledTimes(1);
    expect(view.creator.activeTab).toBe("json");
    expect(view.jsonModel()).toBeInstanceOf(HubTextareaJsonEditorModel);
    expect(view.creator.activeTabMenuItem.componentContent).toBe("svc-tab-json-editor-textarea");
  });

  it("does not switch a disposed Creator when the load finishes", async () => {
    // Arrange
    const first = setup();
    first.creator.switchTab("json");
    const switchTab = vi.spyOn(first.creator, "switchTab");
    first.dispose();
    view = setup();

    // Act
    stubMonaco();
    first.load.resolve((globalThis as unknown as { monaco: Monaco }).monaco);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(switchTab).not.toHaveBeenCalled();
    expect(first.options.onLoadingChange.mock.calls).toEqual([[true], [false]]);
  });

  it("gives Monaco the Hub theme, not Creator's stock dark theme", () => {
    // Arrange
    const monaco = stubMonaco();
    view = setup();
    view.creator.preferredColorPalette = "dark";
    view.creator.activeTab = "json";
    const create = vi.spyOn(
      (globalThis as unknown as { monaco: Monaco }).monaco.editor,
      "create",
    );

    // Act
    (view.jsonModel() as MonacoJsonEditorModel).init(document.createElement("div"));

    // Assert
    expect(create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ theme: "endatix-dark" }),
    );
    expect(monaco.lastEditor()).toBeDefined();
  });
});
