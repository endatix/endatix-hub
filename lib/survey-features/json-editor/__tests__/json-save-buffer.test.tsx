import { renderHook } from "@testing-library/react";
import ace from "ace-builds";
import {
  AceJsonEditorModel,
  SurveyCreatorModel,
  type TabJsonEditorAcePlugin,
} from "survey-creator-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { Result } from "@/lib/result";
import { getJsonModel, useJsonEditor } from "../use-json-editor.hook";
import { conversionSession } from "../../form-diagnostics/conversion-session";
import { bindDefinitionSource } from "../../survey-design/definition-source";

beforeEach(stubResizeObserver);

function openEditor() {
  const creator = new SurveyCreatorModel();
  const publish = vi.fn();
  const { result } = renderHook(() =>
    useJsonEditor({ onJsonStateChange: publish }),
  );
  const unregister = result.current.registerJsonEditor(creator);
  creator.activeTab = "json";
  const { model } = creator.getPlugin<TabJsonEditorAcePlugin>("json");
  if (!(model instanceof AceJsonEditorModel))
    throw new Error("Expected the Ace JSON tab");
  const editor = ace.edit(document.createElement("div"));
  model.init(editor);
  const dispose = () => {
    unregister();
    creator.dispose();
    editor.destroy();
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
  const plugin = creator.getPlugin<TabJsonEditorAcePlugin>("json");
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

it("submits validated Ace edits on top of an exact converted source and rejects an old acknowledgement", () => {
  // Arrange
  const { creator, hook, editor } = view;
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
  const tab = creator.getPlugin<TabJsonEditorAcePlugin>("json").model as AceJsonEditorModel;
  tab.init(editor);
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

it("honors removing an explicit default from a previously saved Ace buffer", () => {
  // Arrange
  const { creator, hook, editor } = view;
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
  const tab = creator.getPlugin<TabJsonEditorAcePlugin>("json").model as AceJsonEditorModel;
  tab.init(editor);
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
