import { createRef, type ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import FormEditorHeader from "../form-editor-header";

const editor = vi.hoisted(() => ({ draft: null as null | {canPublish: boolean; view: {status: string}} }));
vi.mock("../../../edit-draft/draft-editor-context", () => ({useEditorDraft: () => editor.draft}));
vi.mock("../../../edit-draft/draft-status", () => ({DraftSaveStatus: () => null}));
vi.mock("../header-status-context", () => ({HeaderStatusProvider: ({children}: {children: ReactNode}) => children}));

function header() {
  return {
    name: "Workshop", backLabel: "Back", inputRef: createRef<HTMLInputElement>(), isEditingName: false,
    isPending: false, isSaving: false, hasUnsavedChanges: false, isOnJsonTab: false, isJsonModified: false,
    isCurrentThemeModified: false, hasJsonErrors: false, showSavedSuccess: false, saveFormHandler: vi.fn(),
    clearSavedSuccess: vi.fn(), handleKeyDown: vi.fn(), handleNameSave: vi.fn(), handleSaveAndGoBack: vi.fn(),
    setIsEditingName: vi.fn(), setName: vi.fn(),
  };
}

it.each([true, false])("keeps manual Save out of dirty, sending and acknowledged draft states (canPublish: %s)", canPublish => {
  const props = header();
  editor.draft = {canPublish, view: {status: "saved"}};
  const view = render(<FormEditorHeader {...props}/>);
  const save = () => screen.queryByRole("button", {name: "Save"});
  expect(save()).toBeNull();
  view.rerender(<FormEditorHeader {...props} hasUnsavedChanges/>);
  expect(save()).toBeNull();
  editor.draft.view.status = "saving";
  view.rerender(<FormEditorHeader {...props} isOnJsonTab isJsonModified hasUnsavedChanges/>);
  expect(save()).toBeNull();
  editor.draft.view.status = "saved";
  view.rerender(<FormEditorHeader {...props}/>);
  expect(save()).toBeNull();
});

it("still submits the legacy document from Save", () => {
  editor.draft = null;
  const props = header();
  render(<FormEditorHeader {...props} hasUnsavedChanges/>);
  fireEvent.click(screen.getByRole("button", {name: "Save"}));
  expect(props.saveFormHandler).toHaveBeenCalledOnce();
});

it("offers a separate save for a modified Creator theme", () => {
  editor.draft = {canPublish: true, view: {status: "saved"}};
  const props = header();
  render(<FormEditorHeader {...props} isCurrentThemeModified/>);
  fireEvent.click(screen.getByRole("button", {name: "Save theme"}));
  expect(props.saveFormHandler).toHaveBeenCalledOnce();
});
