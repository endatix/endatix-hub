import { renderHook } from "@testing-library/react";
import {
  MonacoJsonEditorModel,
  SurveyCreatorModel,
  type TabJsonEditorMonacoPlugin,
  type TabJsonEditorTextareaPlugin,
} from "survey-creator-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { bindHubJsonTab, stubMonaco } from "@/test/stubs/monaco";
import {
  HubMonacoJsonEditorModel,
  HubTextareaJsonEditorModel,
} from "../hub-json-editor-models";
import { Result } from "@/lib/result";
import { getJsonModel, useJsonEditor } from "../use-json-editor.hook";
import { conversionSession } from "../../form-diagnostics/conversion-session";
import { bindDefinitionSource, definitionSource } from "../../survey-design/definition-source";

beforeEach(stubResizeObserver);

let monaco: ReturnType<typeof stubMonaco>;
beforeEach(() => {
  monaco = stubMonaco();
});

function openEditor() {
  const creator = new SurveyCreatorModel();
  bindHubJsonTab(creator);
  const publish = vi.fn();
  const { result } = renderHook(() =>
    useJsonEditor({ onJsonStateChange: publish }),
  );
  const unregister = result.current.registerJsonEditor(creator);
  creator.activeTab = "json";
  const { model } = creator.getPlugin<TabJsonEditorMonacoPlugin>("json");
  if (!(model instanceof HubMonacoJsonEditorModel))
    throw new Error("Expected the Hub's Monaco JSON tab");
  model.init(document.createElement("div"));
  const editor = monaco.lastEditor();
  const dispose = () => {
    unregister();
    creator.dispose();
  };
  return {
    creator,
    editor,
    hook: result.current,
    publish,
    unregister,
    dispose,
  };
}

function save({ creator, hook }: ReturnType<typeof openEditor>) {
  const prepared = hook.prepareSave(creator);
  if (Result.isError(prepared)) throw new Error(prepared.message);
  return prepared.value.acknowledge;
}

let view: ReturnType<typeof openEditor>;
beforeEach(() => {
  view = openEditor();
});
afterEach(() => view.dispose());

it("opens clean but reports a file import as a change", async () => {
  // Arrange
  const { creator, publish } = view;
  const plugin = creator.getPlugin<TabJsonEditorMonacoPlugin>("json");
  await Promise.resolve();
  expect(publish).not.toHaveBeenCalledWith(
    expect.objectContaining({ isJsonModified: true }),
  );

  // Act
  await new Promise<void>((done) =>
    plugin.importFromFile(new File(['{"title":"Imported"}'], "form.json"), () =>
      done(),
    ),
  );

  // Assert
  expect(publish).toHaveBeenLastCalledWith(
    expect.objectContaining({ isJsonModified: true }),
  );
});

it("recognizes another edit after the submitted text was saved", () => {
  // Arrange
  const { editor, publish } = view;
  editor.setValue('{"title":"First"}');
  expect(publish).toHaveBeenLastCalledWith(
    expect.objectContaining({ isJsonModified: true }),
  );
  const acknowledge = save(view);

  // Act
  expect(acknowledge()).toBe(true);
  publish.mockClear();
  editor.setValue('{"title":"Second"}');

  // Assert
  expect(publish).toHaveBeenLastCalledWith(
    expect.objectContaining({ isJsonModified: true }),
  );
});

it("keeps a newer edit pending when the previous save completes", () => {
  // Arrange
  const { editor } = view;
  editor.setValue('{"title":"Submitted"}');
  const acknowledge = save(view);

  // Act
  editor.setValue('{"title":"Edited during save"}');

  // Assert
  expect(acknowledge()).toBe(false);
  expect(getJsonModel(view.creator)).toEqual(
    Result.success({ title: "Edited during save" }),
  );
});

it("keeps the editor usable for retry after invalid JSON is rejected", () => {
  // Arrange
  const { creator, editor } = view;
  editor.setValue("{");

  // Act & Assert
  expect(Result.isError(getJsonModel(creator))).toBe(true);
  editor.setValue('{"title":"Corrected"}');
  expect(getJsonModel(creator)).toEqual(
    Result.success({ title: "Corrected" }),
  );
  expect(save(view)()).toBe(true);
});

it("disconnects edits and invalidates outstanding saves when the editor is unregistered", () => {
  // Arrange
  const { editor, publish, unregister } = view;
  const acknowledge = save(view);

  // Act
  unregister();
  publish.mockClear();
  editor.setValue('{"title":"Detached"}');

  // Assert
  expect(publish).not.toHaveBeenCalled();
  expect(acknowledge()).toBe(false);
});

it("allows a Designer save after leaving the JSON tab", () => {
  // Arrange
  const { creator } = view;
  const acknowledgeOldTab = save(view);

  // Act
  creator.activeTab = "designer";

  // Assert
  expect(acknowledgeOldTab()).toBe(false);
  expect(save(view)()).toBe(true);
});

it("submits validated Monaco edits on top of an exact converted source and rejects an old acknowledgement", () => {
  // Arrange
  const { creator, hook } = view;
  creator.activeTab = "designer";
  const png = "data:image/png;base64,iVBORw0KGgo=";
  const source = { logo: png, title: { default: "Hello" }, pages: [{ name: "p", visible: true }] };
  creator.JSON = source;
  bindDefinitionSource(creator, source);
  const session = conversionSession(creator)!;
  const snapshot = session.review();
  const stored = "https://storage.example/content/f/1/a.png";
  session.uploads.set(snapshot.inventory.files[0].key, stored);
  session.apply(snapshot);
  creator.activeTab = "json";
  const tab = creator.getPlugin<TabJsonEditorMonacoPlugin>("json").model as MonacoJsonEditorModel;
  // Monaco's init(element) creates the editor; Ace's took one.
  tab.init(document.createElement("div"));
  const editor = monaco.lastEditor();
  editor.setValue(JSON.stringify({ ...JSON.parse(tab.text), title: "Revised" }));

  // Act
  const result = hook.prepareSave(creator);
  if (Result.isError(result)) throw new Error(result.message);
  editor.setValue("{");

  // Assert
  expect(result.value.payload).toEqual({ ...source, title: { default: "Revised" }, logo: stored });
  expect(result.value.acknowledge()).toBe(false);
  expect(Result.isError(hook.prepareSave(creator))).toBe(true);
  editor.setValue(JSON.stringify(result.value.payload));
});

it("honors removing an explicit default from a previously saved Monaco buffer", () => {
  // Arrange
  const { creator, hook } = view;
  creator.activeTab = "designer";
  const source = { logo: "data:image/png;base64,iVBORw0KGgo=", title: { default: "Hello" } };
  creator.JSON = source;
  bindDefinitionSource(creator, source);
  const session = conversionSession(creator)!;
  const snapshot = session.review();
  const logo = "https://storage.example/content/f/1/logo.png";
  session.uploads.set(snapshot.inventory.files[0].key, logo);
  session.apply(snapshot);
  creator.activeTab = "json";
  const tab = creator.getPlugin<TabJsonEditorMonacoPlugin>("json").model as MonacoJsonEditorModel;
  // Monaco's init(element) creates the editor; Ace's took one.
  tab.init(document.createElement("div"));
  const editor = monaco.lastEditor();
  const original = JSON.parse(tab.text);
  editor.setValue(JSON.stringify({ ...original, showTitle: true }));
  const first = hook.prepareSave(creator);
  if (Result.isError(first)) throw new Error(first.message);
  expect(first.value.payload).toMatchObject({ ...source, logo, showTitle: true });
  expect(first.value.acknowledge()).toBe(true);

  // Act
  editor.setValue(JSON.stringify(original));
  const second = hook.prepareSave(creator);

  // Assert
  if (Result.isError(second)) throw new Error(second.message);
  expect(second.value.payload).not.toHaveProperty("showTitle");
  expect(second.value.payload).toMatchObject({ ...source, logo });
});

it("follows the editor when Creator re-runs init() on the JSON tab", () => {
  // Arrange: React re-mounts the tab; Creator disposes the first editor and creates another.
  const { creator, publish } = view;
  const tab = creator.getPlugin<TabJsonEditorMonacoPlugin>("json").model as MonacoJsonEditorModel;
  tab.init(document.createElement("div"));
  return Promise.resolve().then(() => {
    publish.mockClear();

    // Act
    monaco.lastEditor().setValue('{"title":"After re-init"}');

    // Assert
    expect(publish).toHaveBeenLastCalledWith(
      expect.objectContaining({ isJsonModified: true }),
    );
  });
});

it("reports an edit in the textarea the JSON tab falls back to without Monaco", async () => {
  // Arrange: Monaco never loaded, so Creator builds its textarea JSON tab.
  vi.unstubAllGlobals();
  const creator = new SurveyCreatorModel();
  bindHubJsonTab(creator);
  const publish = vi.fn();
  const { result } = renderHook(() =>
    useJsonEditor({ onJsonStateChange: publish }),
  );
  const unregister = result.current.registerJsonEditor(creator);
  creator.activeTab = "json";
  await vi.waitFor(() => expect(creator.activeTab).toBe("json"));
  const { model } = creator.getPlugin<TabJsonEditorTextareaPlugin>("json");
  if (!(model instanceof HubTextareaJsonEditorModel))
    throw new Error("Expected the Hub's textarea JSON tab");
  await Promise.resolve();
  expect(publish).not.toHaveBeenCalledWith(
    expect.objectContaining({ isJsonModified: true }),
  );

  // Act
  model.onTextInput('{"title":"Typed"}');
  await Promise.resolve();

  // Assert
  expect(publish).toHaveBeenLastCalledWith(
    expect.objectContaining({ isJsonModified: true }),
  );
  const prepared = result.current.prepareSave(creator);
  if (Result.isError(prepared)) throw new Error(prepared.message);
  expect(prepared.value.payload).toMatchObject({ title: "Typed" });
  unregister();
  creator.dispose();
});

it("reports a JSON tab whose edits it cannot see", () => {
  // Arrange: Creator's stock tab, built without the Hub's binding.
  const creator = new SurveyCreatorModel();
  const onEditsNotTracked = vi.fn();
  const { result } = renderHook(() => useJsonEditor({ onEditsNotTracked }));
  const unregister = result.current.registerJsonEditor(creator);

  // Act
  creator.activeTab = "json";

  // Assert
  expect(onEditsNotTracked).toHaveBeenCalledTimes(1);
  unregister();
  creator.dispose();
});

describe("text typed for another Creator", () => {
  const other = () => {
    const creator = new SurveyCreatorModel();
    creator.JSON = { title: "Other" };
    return creator;
  };

  it("is refused, and that Creator's canvas is not saved in its place", () => {
    // Arrange
    view.editor.setValue('{"title":"Typed"}');

    // Act
    const prepared = view.hook.prepareSave(other());

    // Assert
    expect(Result.isError(prepared)).toBe(true);
    expect(view.hook.hasEditedText()).toBe(true);
  });

  it("stays when that Creator changes tabs", () => {
    // Arrange
    view.editor.setValue('{"title":"Typed"}');
    const second = other();
    bindDefinitionSource(second, second.JSON);
    const accept = vi.spyOn(definitionSource(second)!, "acceptEditorText");
    const unregister = view.hook.registerJsonEditor(second);

    // Act
    second.activeTab = "preview";

    // Assert
    expect(second.activeTab).toBe("preview");
    expect(accept).not.toHaveBeenCalled();
    expect(view.hook.hasEditedText()).toBe(true);
    unregister();
    expect(view.hook.hasEditedText()).toBe(true);
    second.dispose();
  });

  it("does not hold back that Creator's own canvas when nothing was typed", () => {
    // Act
    const prepared = view.hook.prepareSave(other());

    // Assert
    if (Result.isError(prepared)) throw new Error(prepared.message);
    expect(prepared.value.payload).toMatchObject({ title: "Other" });
  });
});
