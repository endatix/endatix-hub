import type { SetStateAction } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  AudienceImportStatus,
  type AudienceImportView,
} from "@/lib/endatix-api/audience/types";
import {
  showView,
  type HeldFile,
  type RunContext,
  type RunState,
} from "../import-run-steps";

vi.mock("../audience-import.action", () => ({
  getAudienceImportAction: vi.fn(),
  moveAudienceImportAction: vi.fn(),
  sendAudienceImportChunkAction: vi.fn(),
  startAudienceImportAction: vi.fn(),
}));

function viewOf(importId: string, status: string): AudienceImportView {
  return {
    importId,
    status,
    fileName: "panel.csv",
    isTest: false,
    upload: { rowCount: 5, chunkSize: 2, missingChunks: [] },
    runsInBackground: true,
    checkedRowCount: 0,
    check: null,
    written: {
      writtenRowCount: 0,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      rejectedCount: 0,
    },
    rejections: [],
    failure: null,
    canResume: false,
    createdAt: "2026-10-26T10:00:00Z",
    finishedAt: null,
  };
}

/** Runs `showView` on `current` and returns the state it leaves, and the file it holds. */
function show(
  current: RunState,
  view: AudienceImportView,
  held: HeldFile | null = null,
) {
  let state = current;
  const ctx = {
    formId: "1",
    setState: (next: SetStateAction<RunState>) => {
      state = typeof next === "function" ? next(state) : next;
    },
    setError: vi.fn(),
    setNotice: vi.fn(),
    setPending: vi.fn(),
    file: { current: held },
    uploadCancel: { current: false },
  } satisfies RunContext;
  showView(ctx, view);
  return { state, file: ctx.file.current };
}

const shown = (importId: string, status: string): RunState => ({
  kind: "server",
  view: viewOf(importId, status),
});

describe("showView", () => {
  it("shows a newer view of the import on screen", () => {
    const view = viewOf("9", AudienceImportStatus.Writing);
    const { state } = show(shown("9", AudienceImportStatus.Checking), view);
    expect(state).toEqual({ kind: "server", view });
  });

  it("keeps the screen when the view is of another import", () => {
    const current = shown("9", AudienceImportStatus.Checking);
    const view = viewOf("7", AudienceImportStatus.Writing);
    expect(show(current, view).state).toBe(current);
  });

  it("keeps the screen idle", () => {
    const idle: RunState = { kind: "idle" };
    const view = viewOf("9", AudienceImportStatus.Writing);
    expect(show(idle, view).state).toBe(idle);
  });

  it("never moves an ended import back to a running status", () => {
    const current = shown("9", AudienceImportStatus.Completed);
    const view = viewOf("9", AudienceImportStatus.Writing);
    expect(show(current, view).state).toBe(current);
  });

  it("lets go of the file's rows once that import ends", () => {
    const held = { importId: "9" } as HeldFile;
    const view = viewOf("9", AudienceImportStatus.Completed);
    const current = shown("9", AudienceImportStatus.Writing);
    expect(show(current, view, held).file).toBeNull();
    const other = { importId: "7" } as HeldFile;
    expect(show(current, view, other).file).toBe(other);
  });
});
