"use client";

import { useEffect, useRef, useState } from "react";
import { usePollWhileVisible } from "@/lib/hooks/use-poll-while-visible";
import { useRouter } from "next/navigation";
import {
  AudienceImportStatus,
  CURRENT_IMPORT,
  type AudienceImportView,
  type StartAudienceImportRequest,
} from "@/lib/endatix-api/audience/types";
import { Result } from "@/lib/result";
import { isPolling, isTerminal, type UploadFile } from "./import-run";
import {
  continueUpload,
  moveImport,
  readImport,
  showView,
  startImport,
  type HeldFile,
  type RunContext,
  type RunState,
} from "./import-run-steps";

export type { RunState } from "./import-run-steps";

export { POLL_INTERVAL_MS } from "@/lib/hooks/use-poll-while-visible";

const IDLE: RunState = { kind: "idle" };

/** The latest callback, for an effect that must not restart when it changes. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/**
 * The import the server works on while nobody here waits for a reply: a Check, a write, or an
 * upload another tab (or an earlier visit) is sending.
 */
function watchedImport(state: RunState, held: HeldFile | null): string | null {
  if (state.kind !== "server") return null;
  const { status, importId } = state.view;
  const elsewhere =
    status === AudienceImportStatus.Uploading && held?.importId !== importId;
  return isPolling(status) || elsewhere ? importId : null;
}

/** Reads that import every 2 s, paused while hidden; a read that lands after cleanup is dropped. */
function usePolling(
  formId: string,
  importId: string | null,
  onRead: (view: AudienceImportView) => void,
) {
  usePollWhileVisible(importId && `${formId}:${importId}`, () => readImport(formId, importId!), result => {
    if (Result.isSuccess(result)) onRead(result.value);
  });
}

/** Opens on the form's unfinished import, if it has one (B5). */
function useCurrentImport(
  formId: string,
  onFound: (view: AudienceImportView) => void,
) {
  const onFoundRef = useLatest(onFound);
  useEffect(() => {
    let live = true;
    void readImport(formId, CURRENT_IMPORT).then((read) => {
      if (live && Result.isSuccess(read)) onFoundRef.current(read.value);
    });
    return () => {
      live = false;
    };
  }, [formId, onFoundRef]);
}

/** The ended import whose write changed the People list, keyed so it refreshes once. */
function endedWrite(state: RunState): string | null {
  if (state.kind !== "server" || !isTerminal(state.view.status)) return null;
  const { status, importId, written } = state.view;
  const wrote =
    status === AudienceImportStatus.Completed || written.writtenRowCount > 0;
  return wrote ? `${importId}:${status}` : null;
}

/** Refreshes the People list once a write ends, completed or stopped partway, panel open or not. */
function useRefreshAfterWrite(state: RunState) {
  const router = useRouter();
  const ended = endedWrite(state);
  useEffect(() => {
    if (ended) router.refresh();
  }, [ended, router]);
}

/** The import's state and the context the run steps act on. */
function useRunContext(formId: string) {
  const [state, setState] = useState<RunState>(IDLE);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const file = useRef<HeldFile | null>(null);
  const uploadCancel = useRef(false);
  const ctx: RunContext = {
    formId,
    setState,
    setError,
    setNotice,
    setPending,
    file,
    uploadCancel,
  };
  return { state, error, notice, pending, ctx };
}

/** Back to no import: the outcome was read, or a failed start is left behind. */
function dismissRun(ctx: RunContext) {
  ctx.file.current = null;
  ctx.setError(null);
  ctx.setNotice(null);
  ctx.setState(IDLE);
}

/** A failed upload this tab still holds the rows for. */
function canSendAgainOf(state: RunState, file: HeldFile | null): boolean {
  return (
    state.kind === "server" &&
    state.view.status === AudienceImportStatus.Uploading &&
    file?.importId === state.view.importId
  );
}

function runActions(ctx: RunContext, state: RunState) {
  const view = state.kind === "idle" ? null : state.view;
  const continueWith = async (picked: Result<UploadFile>) => {
    if (state.kind === "server") await continueUpload(ctx, state.view, picked);
  };
  const move = (to: Parameters<typeof moveImport>[2]) => async () =>
    view ? moveImport(ctx, view, to) : false;
  return {
    start: (request: StartAudienceImportRequest, file: UploadFile) =>
      startImport(ctx, request, file),
    continueWith,
    sendAgain: () =>
      ctx.file.current && continueWith(Result.success(ctx.file.current)),
    confirm: move(AudienceImportStatus.Writing),
    resume: move(AudienceImportStatus.Writing),
    cancel: move(AudienceImportStatus.Canceled),
    dismiss: () => dismissRun(ctx),
  };
}

/**
 * The form's staged import: start it, send the file in chunks, follow the Check and the write,
 * confirm, cancel or resume. `onFound` runs when the form already has an unfinished import.
 */
export function useAudienceImport(
  formId: string,
  { onFound }: { onFound: () => void },
) {
  const { state, ctx, ...flags } = useRunContext(formId);
  useCurrentImport(formId, (view) => {
    ctx.setState((current) =>
      current.kind === "idle" ? { kind: "server", view } : current,
    );
    onFound();
  });
  usePolling(formId, watchedImport(state, ctx.file.current), (view) =>
    showView(ctx, view),
  );
  useRefreshAfterWrite(state);
  const canSendAgain = canSendAgainOf(state, ctx.file.current);
  return { state, ...flags, canSendAgain, ...runActions(ctx, state) };
}

export type AudienceImportRun = ReturnType<typeof useAudienceImport>;
