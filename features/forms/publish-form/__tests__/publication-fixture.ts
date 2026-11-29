import { vi } from "vitest";
import { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";
import type { FormCheckFinding, FormDraft, FormPublication } from "@/lib/endatix-api/forms/types";

export const head: FormDraft = {
  version:"7", contentHash:"draft-hash", jsonData:"{}", activeNumber:1,
  recordsSinceSnapshot:0, hasUnpublishedChanges:true,
};
export const queued: FormPublication = {
  id:"42", formId:"16", draftVersion:"7", status:"queued", requestedAt:"2026-10-01T00:00:00Z",
};
export const completed: FormPublication = {
  ...queued,status:"completed",definitionNumber:2,definitionId:"123",outcome:"published",
};
export function session(local:FormCheckFinding[] = [], savedHead = head) {
  const controller = new DraftAutosave(DraftAutosave.empty(savedHead), {
    persist:vi.fn(),send:vi.fn(),change:vi.fn(),load:vi.fn(),online:()=>true,sessionId:"session",
  });
  return {controller,scope:"editor-scope",head:savedHead,formId:"16",local,
    published:vi.fn(),close:vi.fn(),interrupt:vi.fn()};
}
