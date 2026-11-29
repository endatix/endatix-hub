import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { DraftAutosave, type WriteResult } from "@/lib/survey-features/draft-autosave/controller";
import { discardDraftAction } from "../../edit-draft/save-draft.action";
import { reviewedDiscard } from "../status-observation";
import { DiscardDialog } from "../ui/discard-dialog";

vi.mock("../../edit-draft/save-draft.action", () => ({discardDraftAction: vi.fn()}));
const head = {version:"7", contentHash:"draft", jsonData:'{"title":"edit"}', activeNumber:2, hasUnpublishedChanges:true, recordsSinceSnapshot:0};
const diff = {publishedNumber:2, eTag:'"7"', changes:[], liveTargetToken:"reviewed-target"};
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", {name});

function dialog() {
  const load = vi.fn();
  const controller = new DraftAutosave(DraftAutosave.empty(head), {load, persist:async () => {}, sessionId:"my-tab", online:()=>true, change:vi.fn(), send:vi.fn()});
  const draft = {formId:"12", scope:"editor", controller, view:{head, status:"saved" as const, count:0}, creator:null,setCreator:vi.fn(), canPublish:false};
  function Editor() {
    const [open, setOpen] = useState(true);
    const review = {...reviewedDiscard(head, diff)!, head, revision:controller.revision};
    return open && <DiscardDialog draft={draft} review={review} trigger={{current:null}} dirty={false} reason="" close={() => setOpen(false)}/>;
  }
  render(<Editor/>);
  return {controller, load};
}

it("requires an affirmative target from the same comparison as the reviewed number and draft", () => {
  expect(reviewedDiscard(head, {...diff, liveTargetToken:undefined})).toBeUndefined();
  expect(reviewedDiscard(head, {...diff, publishedNumber:null})).toBeUndefined();
  expect(reviewedDiscard(head, {...diff, publishedNumber:3})).toBeUndefined();
  expect(reviewedDiscard(head, {...diff, eTag:'"8"'})).toBeUndefined();
  const projected = {...head,version:"0",baselineToken:"a".repeat(64)};
  expect(reviewedDiscard(projected, {...diff, eTag:'"0"', baselineToken:"b".repeat(64)})).toBeUndefined();
});

it("cancels without deleting or replacing the canvas", () => {
  const {load} = dialog();
  fireEvent.click(button("Cancel"));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(discardDraftAction).not.toHaveBeenCalled();
  expect(load).not.toHaveBeenCalled();
});

it("sends only the reviewed observations once and restores the acknowledged canvas", async () => {
  const {controller, load} = dialog();
  const response = Promise.withResolvers<WriteResult>();
  vi.mocked(discardDraftAction).mockReturnValueOnce(response.promise);
  fireEvent.click(button("Discard changes"));
  expect(button("Discarding…").disabled).toBe(true);
  fireEvent.click(button("Discarding…"));
  await waitFor(() => expect(discardDraftAction).toHaveBeenCalledExactlyOnceWith("12", "editor", {
    version:"7", baselineToken:undefined, liveTarget:{publishedNumber:2, liveTargetToken:"reviewed-target"},
  }));
  response.resolve({kind:"saved", head:{...head, version:"8", jsonData:"{}", hasUnpublishedChanges:false}});
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(load).toHaveBeenCalledWith("{}");
  expect(controller.localDocument).toBe("{}");
});

it("offers explicit reload on 412 while keeping the current document and peer head untouched", async () => {
  const {controller, load} = dialog();
  vi.mocked(discardDraftAction).mockResolvedValueOnce({kind:"stale", head:{...head, activeNumber:3}});
  fireEvent.click(button("Discard changes"));
  expect(await screen.findByRole("heading",{name:"The draft changed"})).toBeTruthy();
  expect(button("Reload").disabled).toBe(false);
  fireEvent.click(button("Cancel"));
  expect(controller.savedHead).toBe(head);
  expect(load).not.toHaveBeenCalled();
});

it("offers reload rather than repeating a delete whose reply was lost", async () => {
  dialog();
  vi.mocked(discardDraftAction).mockRejectedValueOnce(new Error("response lost"));
  fireEvent.click(button("Discard changes"));
  await screen.findByRole("button", {name:"Reload"});
  expect(screen.queryByRole("button", {name:"Discard changes"})).toBeNull();
  expect(screen.queryByText("Nothing was discarded.")).toBeNull();
  expect(discardDraftAction).toHaveBeenCalledTimes(1);
});
