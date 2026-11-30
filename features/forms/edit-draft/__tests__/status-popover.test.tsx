import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { DraftAutosave, type DraftStatus } from "@/lib/survey-features/draft-autosave/controller";
import { Result } from "@/lib/result";
import { readEditorStatus } from "../../publish-form/publication.action";
import { StatusPopover } from "../status-popover";
import { DraftHeaderStatus } from "../../ui/editor/header-status-context";
import { stubResizeObserver } from "@/test/stubs/resize-observer";

vi.mock("../../publish-form/publication.action", () => ({ readEditorStatus: vi.fn() }));
const head = {version:"7", jsonData:"{}", activeNumber:2, hasUnpublishedChanges:true, recordsSinceSnapshot:0, contentHash:"draft"};

function status(status: DraftStatus, count = 0) {
  const controller = new DraftAutosave(DraftAutosave.empty(head), {
    sessionId:"tab", persist:vi.fn(), send:vi.fn(), change:vi.fn(), load:vi.fn(), online:() => true,
  });
  const draft = {view:{status, head, count}, formId:"16", scope:"editor", canPublish:true, creator:null,setCreator:vi.fn(), controller};
  return render(<DraftHeaderStatus draft={draft}><StatusPopover draft={draft} dirty={false}/></DraftHeaderStatus>);
}

beforeEach(() => {
  stubResizeObserver();
  vi.mocked(readEditorStatus).mockResolvedValue(Result.success({
    diff: {publishedNumber:2, eTag:'"7"', changes:[{kind:"changed", path:"/title"}]},
    fresh:undefined, activeNumber:2, check:"Needs review", publishedBy:"9007199254740993", publishedAt:"2026-11-28T09:12:00Z",
  }));
});

it("shows observed live, changes and check details without actions", async () => {
  // Arrange
  status("saved");
  const trigger = screen.getByRole("button", {name:"Saved"});
  // Act
  fireEvent.focus(trigger);
  const panel = within(await screen.findByRole("group", {name:"Form status"}));
  // Assert
  expect(await panel.findByText("1 unpublished change since v2")).toBeTruthy();
  expect(panel.getByText("Export names · Needs review")).toBeTruthy();
  expect(panel.getByText(/by user 9007199254740993/)).toBeTruthy();
  expect(panel.queryByRole("button")).toBeNull();
  expect(panel.queryByRole("link")).toBeNull();
});

it("reports unsynced device changes while offline without reading the network", () => {
  // Arrange
  status("offline", 1);
  // Act
  fireEvent.click(screen.getByRole("button", {name:"Offline · 1 change on this device"}));
  // Assert
  expect(screen.getByText(/1 change on this device, they sync/)).toBeTruthy();
  expect(readEditorStatus).not.toHaveBeenCalled();
});

it("explains why editing is paused without offering a resolution in the status popover", () => {
  status("conflict", 1);
  fireEvent.focus(screen.getByRole("button", {name: "Changed elsewhere"}));
  const details = within(screen.getByRole("group", {name: "Form status"}));
  expect(details.getByText(/editing is paused/i)).toBeTruthy();
  expect(details.queryByRole("button")).toBeNull();
  expect(readEditorStatus).not.toHaveBeenCalled();
});
