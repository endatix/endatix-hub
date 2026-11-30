import { act, renderHook } from "@testing-library/react";
import ace from "ace-builds";
import { AceJsonEditorModel, SurveyCreatorModel, type TabJsonEditorAcePlugin } from "survey-creator-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { DesignSurveyProvider, useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { base, editor } from "@/lib/survey-features/draft-autosave/__tests__/draft-editor-fixture";
import { useFormJsonEditor } from "../use-form-json-editor";

let session: ReturnType<typeof editor>;
const setCreator = vi.fn();
vi.mock("../../../edit-draft/draft-editor-context", () => ({
  useEditorDraft: () => ({ controller: session.controller, view: session.ports.change.mock.lastCall![0], setCreator }),
}));

const choice = (value: string) => `{"elements":[{"type":"dropdown","name":"pick","choices":[${value}]}]}`;
const durable = '{ "description": "Existing", "title": "Saved" }';
const reordered = '{"title":"Saved","description":"Existing"}';

function mount() {
  const creator = new SurveyCreatorModel();
  const hook = renderHook(() => ({
    json: useFormJsonEditor(creator, "Synthetic"),
    state: useSurveyDesigner(),
  }), { wrapper: DesignSurveyProvider });
  const unregister = hook.result.current.json.registerJsonEditor(creator);
  act(() => { creator.activeTab = "json"; });
  const { model } = creator.getPlugin<TabJsonEditorAcePlugin>("json");
  if (!(model instanceof AceJsonEditorModel)) throw new Error("Expected Ace");
  const aceEditor = ace.edit(document.createElement("div"));
  act(() => model.init(aceEditor));
  const type = (text: string) => act(() => { aceEditor.setValue(text); });
  const dispose = () => { unregister(); hook.unmount(); creator.dispose(); aceEditor.destroy(); };
  return { creator, type, aceEditor, hook, dispose };
}

let ui: ReturnType<typeof mount>;
beforeEach(() => {
  stubResizeObserver();
  session = editor(undefined, { ...base, jsonData: durable });
  ui = mount();
});
afterEach(async () => { ui.dispose(); await session.controller.close(); });

it("keeps an unrepresentable numeric choice in Ace and recovery storage without submitting a rounded draft", async () => {
  // Act
  const authored = choice("9007199254740993");
  ui.type(authored);
  await act(() => session.controller.flush());
  act(() => { ui.creator.activeTab = "designer"; });

  // Assert
  expect(session.ports.send).not.toHaveBeenCalled();
  expect(session.stored().rawText).toBe(authored);
  expect(session.ports.change.mock.lastCall![0].message).toContain("cannot represent");
  expect(session.controller.isSaved).toBe(false);
  expect(ui.creator.activeTab).toBe("json");
  expect(ui.aceEditor.getValue()).toBe(authored);
  expect(ui.hook.result.current.state.hasUnsavedChanges).toBe(true);
});

it("clears the submitted JSON revision after a no-op and keeps the server's original source", async () => {
  // Arrange
  session.ports.send.mockResolvedValue({ kind: "saved", head: session.controller.savedHead });
  ui.type(reordered);

  // Act
  await act(() => session.controller.flush());
  ui.hook.rerender();

  // Assert
  expect(session.ports.send).toHaveBeenCalledOnce();
  expect(session.stored().base.jsonData).toBe(durable);
  expect(ui.hook.result.current.state.hasUnsavedChanges).toBe(false);
  expect(ui.hook.result.current.state.isJsonModified).toBe(false);
});

it("keeps an older acknowledgement from clearing an edit that was undone back to the submitted text", () => {
  // Arrange
  ui.type(reordered);
  const acknowledge = ui.hook.result.current.json.captureJsonSave();
  const manager = ui.aceEditor.session.getUndoManager();
  manager.startNewGroup();
  act(() => { ui.aceEditor.navigateFileEnd(); ui.aceEditor.insert(" "); });

  // Act
  act(() => ui.aceEditor.undo());

  // Assert
  expect(ui.aceEditor.getValue()).toBe(reordered);
  expect(acknowledge()).toBe(false);
  expect(ui.hook.result.current.state.hasUnsavedChanges).toBe(true);
});

it.each([false,true])("acknowledges only unchanged input in a reactivated Ace tab (newer edit: %s)", async newer => {
  // Arrange
  const head = session.controller.savedHead;
  const reply = Promise.withResolvers<{kind:"saved"; head: typeof head}>();
  session.ports.send.mockReturnValueOnce(reply.promise);
  ui.type(reordered);
  const saving = session.controller.flush();
  await vi.waitFor(() => expect(session.ports.send).toHaveBeenCalledOnce());

  // Act
  act(() => { ui.creator.activeTab = "designer"; ui.creator.activeTab = "json"; });
  const reopened = ace.edit(document.createElement("div"));
  const model = ui.creator.getPlugin<TabJsonEditorAcePlugin>("json").model;
  if (!(model instanceof AceJsonEditorModel)) throw new Error("Expected Ace");
  try {
    await act(async () => { model.init(reopened); });
    if (newer) act(() => reopened.setValue(choice("9007199254740993")));
    await act(async () => { reply.resolve({kind:"saved", head}); await saving; });
    ui.hook.rerender();

    // Assert
    expect(session.controller.isSaved).toBe(!newer);
    expect(session.ports.send).toHaveBeenCalledOnce();
    expect(session.stored().base.jsonData).toBe(durable);
    expect(ui.hook.result.current.state.hasUnsavedChanges).toBe(newer);
    if (newer) expect(session.stored().rawText).toBe(choice("9007199254740993"));
  } finally { reopened.destroy(); }
});

it("keeps newer exact source dirty when an older no-op completes and the next save fails", async () => {
  // Arrange
  const head = session.controller.savedHead;
  const first = Promise.withResolvers<{kind: "saved"; head: typeof head}>();
  session.ports.send.mockReturnValueOnce(first.promise).mockResolvedValueOnce({kind: "offline", message: "Offline"});
  ui.type(reordered);
  const saving = session.controller.flush();
  await vi.waitFor(() => expect(session.ports.send).toHaveBeenCalledOnce());

  // Act
  const next = choice("9007199254740992");
  ui.type(next);
  await act(async () => { first.resolve({kind: "saved", head}); await saving; await session.controller.flush(); });
  ui.hook.rerender();

  // Assert
  expect(session.stored().base.jsonData).toBe(durable);
  expect(session.stored().request?.jsonData).toBe(next);
  expect(ui.hook.result.current.state.hasUnsavedChanges).toBe(true);
  expect(ui.aceEditor.getValue()).toBe(next);
});

it("restores the refused input after reopening the queue and saves the corrected safe choice exactly", async () => {
  // Arrange
  ui.type(choice("9007199254740993"));
  await session.controller.close();
  ui.dispose();
  session = editor(session.stored(), session.controller.savedHead);
  expect(session.status()).toBe("recovery");
  await session.controller.resolve(true);
  expect(session.controller.rawText).toBe(choice("9007199254740993"));
  ui = mount();

  // Act
  const safe = choice("9007199254740991");
  session.ports.send.mockImplementation(async request => ({ kind: "saved", head: {...base, jsonData: request.jsonData} }));
  ui.type(safe);
  await act(() => session.controller.flush());
  ui.hook.rerender();

  // Assert
  expect(session.stored().base.jsonData).toBe(safe);
  expect(session.stored().rawText).toBeUndefined();
  expect(session.controller.isSaved).toBe(true);
  expect(ui.hook.result.current.state.isJsonModified).toBe(false);
});
