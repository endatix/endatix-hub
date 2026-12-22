"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { SecureConnectionRequiredError } from "@endatix/survey-journal/hash";
import { LoadingState } from "@/components/common/loading-state";
import { Result } from "@/lib/result";
import type {
  DraftAutosave,
  DraftView,
} from "@/lib/survey-features/draft-autosave/controller";
import { useReadOnFocus } from "@/lib/survey-features/draft-autosave/use-read-on-focus";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { DraftResolution } from "./draft-resolution";
import type { EditorDraft } from "./load-designer-document.server";
import { openEditor } from "./open-editor";
import { readDraftHeadAction } from "./read-draft-head.action";

type ShowDocument = (jsonData: string) => void;

export interface DraftSession {
  controller: DraftAutosave;
  view: DraftView;
  /** Connects the designer's canvas; returns how to disconnect it. */
  bindCanvas(show: ShowDocument): () => void;
  /** Shows a document the autosave already holds. */
  show: ShowDocument;
  /** Reopens a conflict the author closed without choosing. */
  review(): void;
}

const DraftSessionContext = createContext<DraftSession | null>(null);

/** The open draft, or `null` while the designer saves the live form by hand. */
export const useDraftSession = () => useContext(DraftSessionContext);

/** Edits the server does not have yet, or that this browser could not keep. */
function hasUnsentWork({ count, status }: DraftView) {
  return count > 0 || status === "unkept";
}

type Opened = { controller?: DraftAutosave; view?: DraftView; error?: string };

function openError(error: unknown) {
  return error instanceof SecureConnectionRequiredError
    ? error.message
    : "Could not open the draft. Reload to try again.";
}

function useOpenedDraft(draft: EditorDraft, load: ShowDocument): Opened {
  const [opened, setOpened] = useState<Opened>({});
  useEffect(() => {
    const abort = new AbortController();
    const change = (view: DraftView) =>
      setOpened((prior) => ({ ...prior, view }));
    openEditor(draft, { change, load }, abort.signal).then(
      (controller) => setOpened((prior) => ({ ...prior, controller })),
      (error: unknown) => {
        if (!abort.signal.aborted) setOpened({ error: openError(error) });
      },
    );
    return () => abort.abort();
  }, [draft, load]);
  return opened;
}

function useCanvasBinding() {
  const canvas = useRef<ShowDocument | null>(null);
  const show = useCallback<ShowDocument>((json) => canvas.current?.(json), []);
  const bindCanvas = useCallback((next: ShowDocument) => {
    canvas.current = next;
    return () => {
      canvas.current = null;
    };
  }, []);
  return { show, bindCanvas };
}

/** Another editor's save shows when the author comes back to the tab, unless the JSON tab is open. */
function useFreshHead(
  { formId, scope }: EditorDraft,
  controller: DraftAutosave | undefined,
) {
  const { isOnJsonTab } = useSurveyDesigner();
  useReadOnFocus(
    controller ? scope : null,
    () => readDraftHeadAction(formId, scope),
    (head) => {
      if (isOnJsonTab || !Result.isSuccess(head)) return;
      void controller?.refreshPublishedHead(head.value).catch(() => {
        // The device write failed; the status shows it.
      });
    },
  );
}

function useUnsavedFlag(view: DraftView | undefined) {
  const { isJsonModified, setHasUnsavedChanges } = useSurveyDesigner();
  const unsaved = isJsonModified || (!!view && hasUnsentWork(view));
  useEffect(() => {
    setHasUnsavedChanges(unsaved);
  }, [unsaved, setHasUnsavedChanges]);
}

type DraftSessionProviderProps = { draft: EditorDraft; children: ReactNode };

/**
 * Autosaves the designer to the form's draft. Mount it with `key={draft.scope}`: a page refresh may
 * bring a newer head, and an open editor must meet that through its next save, not lose its canvas.
 */
export function DraftSessionProvider({
  draft: latest,
  children,
}: Readonly<DraftSessionProviderProps>) {
  const [draft] = useState(latest);
  const { show, bindCanvas } = useCanvasBinding();
  const { controller, view, error } = useOpenedDraft(draft, show);
  const [closedHead, setClosedHead] = useState<DraftView["head"]>();
  useFreshHead(draft, controller);
  useUnsavedFlag(view);
  const review = useCallback(() => setClosedHead(undefined), []);
  const session = useMemo(
    () =>
      controller && view
        ? { controller, view, bindCanvas, show, review }
        : null,
    [controller, view, bindCanvas, show, review],
  );
  if (error) {
    return (
      <p role="alert" className="p-6">
        {error}
      </p>
    );
  }
  if (!session) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingState label="Opening draft..." />
      </div>
    );
  }
  return (
    <DraftSessionContext value={session}>
      {children}
      {session.view.head !== closedHead && (
        <DraftResolution
          draft={draft}
          controller={session.controller}
          view={session.view}
          onClose={() => setClosedHead(session.view.head)}
        />
      )}
    </DraftSessionContext>
  );
}
