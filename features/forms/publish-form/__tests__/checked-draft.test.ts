import { expect, it, vi } from "vitest";
import { checkedDraft } from "../checked-draft";
import { DraftAutosave, type DraftWrite } from "@/lib/survey-features/draft-autosave/controller";
import type { FormDraft } from "@/lib/endatix-api/forms/types";

const initial: FormDraft = {version:"6", jsonData:'{"title":"saved"}', contentHash:"saved", activeNumber:2,
  hasUnpublishedChanges:true, recordsSinceSnapshot:0};
function editor() {
  const send = async (request:DraftWrite) => ({kind:"saved" as const, head:{...initial, version:"7",
    jsonData:request.jsonData, hasUnpublishedChanges:request.jsonData !== "{}"}});
  return new DraftAutosave(DraftAutosave.empty(initial), {sessionId:"tab", send, persist:vi.fn(),
    change:vi.fn(), load:vi.fn(), online:()=>true});
}

it("does not open Publish when a queued revert flushes to the existing live content", async () => {
  const controller = editor();
  controller.edit("{}");
  const checked = await checkedDraft(controller, async () => [], () => false);
  expect(checked).toEqual({notice:"No changes since v2."});
  expect(controller.savedHead.hasUnpublishedChanges).toBe(false);
  await controller.close();
});

it.each([false,true])("preserves an edit made during asynchronous checks (already saved: %s)", async saved => {
  const controller = editor();
  const checked = await checkedDraft(controller, async () => {
    controller.edit('{"title":"newer edit"}');
    if (saved) await controller.flush();
    return [];
  }, () => false);
  expect(checked.snapshot).toBeUndefined();
  expect(controller.localDocument).toBe('{"title":"newer edit"}');
  expect(controller.isSaved).toBe(saved);
  await controller.close();
});
