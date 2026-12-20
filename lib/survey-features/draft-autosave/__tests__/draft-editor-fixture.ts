import { vi } from "vitest";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import fixture from "@/packages/survey-journal/__tests__/fixtures/title-and-rename.json";
import {
  DraftAutosave,
  type DraftQueue,
  type DraftView,
  type DraftWrite,
  type WriteResult,
} from "../controller";

export const base: FormDraft = {
  version: "9007199254740993",
  contentHash: "original",
  jsonData: JSON.stringify(fixture.base),
  recordsSinceSnapshot: 199,
  hasUnpublishedChanges: false,
};
export function editor(queue = DraftAutosave.empty(base), server = base) {
  let disk = structuredClone(queue);
  const ports = {
    sessionId: "tab",
    online: vi.fn(() => true),
    load: vi.fn(),
    change: vi.fn<(view: DraftView) => void>(),
    persist: vi.fn(async (state: DraftQueue) => {
      disk = structuredClone(state);
    }),
    send: vi.fn<(request: DraftWrite) => Promise<WriteResult>>(),
  };
  const controller = new DraftAutosave(queue, ports);
  controller.open(server);
  return {
    controller,
    ports,
    stored: () => disk,
    status: () => ports.change.mock.lastCall?.[0].status,
  };
}
