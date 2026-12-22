import type { DraftAcknowledgement } from "@/lib/endatix-api/forms/draft-types";
import {
  DraftAutosave,
  type DraftPorts,
  type DraftQueue,
  type DraftView,
  type DraftWrite,
  type WriteResult,
} from "@/lib/survey-features/draft-autosave/controller";
import { openDraftStore } from "@/lib/survey-features/draft-autosave/idb-draft-store";
import { TelemetryLogger } from "@/features/telemetry";
import { SecureConnectionRequiredError } from "@endatix/survey-journal/hash";
import type { EditorDraft } from "./load-designer-document.server";
import { saveDraftAction } from "./save-draft.action";

interface EditorBindings {
  change(view: DraftView): void;
  load(jsonData: string): void;
}

type DeviceStore = Pick<DraftPorts, "sessionId" | "persist"> & {
  queue?: DraftQueue;
  release(): void;
};

/** For a browser that cannot open its database: edits still reach the server, and each failed write shows as not kept. */
function unkeptStore(): DeviceStore {
  return {
    sessionId: crypto.randomUUID(),
    persist: () => Promise.reject(new Error("No device store.")),
    release: () => {},
  };
}

async function deviceStore(
  { scope, head }: EditorDraft,
  signal: AbortSignal,
): Promise<DeviceStore> {
  try {
    return await openDraftStore(scope, head, signal);
  } catch (error) {
    // Without a secure connection the server save fails too, so there is nothing to carry on with.
    if (signal.aborted || error instanceof SecureConnectionRequiredError)
      throw error;
    TelemetryLogger.error("The browser's draft store did not open", error);
    return unkeptStore();
  }
}

/** The head after an autosave: the survey that was sent, under the version the server gave it. */
function acknowledgedHead(
  controller: DraftAutosave,
  { jsonData }: DraftWrite,
  { version, contentHash, recordsSinceSnapshot }: DraftAcknowledgement,
) {
  return {
    ...controller.savedHead,
    version,
    contentHash,
    recordsSinceSnapshot,
    jsonData,
    baselineToken: undefined,
    hasUnpublishedChanges: true,
  };
}

/** Going online or offline, or back to the tab after a sign-in elsewhere, tries the save again. */
function resumeOnReturn(controller: DraftAutosave, signal: AbortSignal) {
  const resume = () => void controller.resume();
  for (const event of ["online", "offline", "focus"])
    window.addEventListener(event, resume, { signal });
}

/** Opens the draft with any edits this browser still holds, and saves until `signal` aborts. */
export async function openEditor(
  draft: EditorDraft,
  bindings: EditorBindings,
  signal: AbortSignal,
): Promise<DraftAutosave> {
  const { formId, scope, head } = draft;
  const store = await deviceStore(draft, signal);
  const send = async (request: DraftWrite): Promise<WriteResult> => {
    const reply = await saveDraftAction(formId, scope, request);
    if (reply.kind !== "acknowledged") return reply;
    const saved = acknowledgedHead(controller, request, reply.acknowledgement);
    return { kind: "saved", head: saved };
  };
  const controller = new DraftAutosave(
    store.queue ?? DraftAutosave.empty(head),
    {
      ...bindings,
      send,
      sessionId: store.sessionId,
      persist: store.persist,
      online: () => navigator.onLine,
    },
  );
  resumeOnReturn(controller, signal);
  const close = () => void controller.close().finally(store.release);
  signal.addEventListener("abort", close, { once: true });
  controller.open(head);
  return controller;
}
