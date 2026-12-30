"use client";

import { useCallback, useMemo, useState, type RefObject } from "react";
import {
  sameObservation,
  type DraftObservation,
} from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { liveVersionOf } from "@/lib/survey-features/draft-autosave/published-head";
import { useReadOnFocus } from "@/lib/survey-features/draft-autosave/use-read-on-focus";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import type { LoadedSurvey } from "@/lib/survey-features/survey-design/ui";
import { Result } from "@/lib/result";
import { parseSurveyJson } from "@/lib/survey-js";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import type { DesignerOwner } from "./designer-access.server";
import { newestDraft, rememberDraft } from "./newest-draft";
import { readDraftAction } from "./read-draft.action";
import { fieldInUse } from "./typing-on-canvas";
import {
  useDraftAutosave,
  type DraftAutosaving,
  type DraftToEdit,
} from "./use-draft-autosave";

/**
 * What a publication left of the draft this designer has. `isLive`: it made this very draft live.
 * A draft saved elsewhere meanwhile leaves this canvas on its own version, still unpublished.
 */
function afterPublication(
  own: FormDraft,
  read: Result<FormDraft> | undefined,
  isLive: boolean,
): FormDraft {
  if (!read || Result.isError(read))
    return isLive ? { ...own, hasUnpublishedChanges: false } : own;
  if (read.value.contentHash === own.contentHash) return read.value;
  return {
    ...own,
    ...liveVersionOf(read.value),
    hasUnpublishedChanges: !isLive,
  };
}

/** The canvas of someone who may edit takes no edits: this browser cannot save, or still saves the last ones. */
function cannotEditYet({ error, isFinishing }: DraftAutosaving) {
  return !!error || isFinishing;
}

/** The autosave shows the draft on an editor's canvas. */
const SHOWN_BY_AUTOSAVE: LoadedSurvey = { json: null };

type FormDraftOptions = DesignerOwner &
  Omit<DraftToEdit, "page"> & {
    opened: FormDraft;
    /** Publish or Discard asks about the draft on screen, so no other one may take its place. */
    isDialogOpen: RefObject<boolean>;
  };

/** The draft of someone who can only look: it changes when they load another one, and is never saved. */
function useViewedDraft(scope: string, opened: FormDraft) {
  const [shown, setShown] = useState(() => newestDraft(scope, opened));
  /** Remembered for the browser's Back, which shows the page as it was first read. */
  const setHead = useCallback(
    (next: FormDraft) => {
      rememberDraft(scope, next);
      setShown(next);
    },
    [scope],
  );
  const [conflict, setConflict] = useState<FormDraft>();
  const loaded = useMemo<LoadedSurvey>(
    () => ({ json: parseSurveyJson(shown.jsonData) ?? {} }),
    // A refreshed badge must not load the same survey again.
    [shown.jsonData],
  );
  const settle = useCallback(
    (loadTheirs: boolean) => {
      if (loadTheirs && conflict) setHead(conflict);
      setConflict(undefined);
    },
    [conflict, setHead],
  );
  return { head: shown, setHead, loaded, conflict, setConflict, settle };
}

const changedAt = (draft: FormDraft | undefined) => draft?.lastModifiedAt;

/** When one's own version and the saved draft were last changed, as far as that is known. */
function lastChanges({ controller, view }: DraftAutosaving) {
  return {
    mineAt: controller?.hasUnsavedWork ? controller.editedAt : undefined,
    // Of a conflict only: any other head can carry the time of an earlier save.
    theirsAt: view?.status === "conflict" ? changedAt(view.head) : undefined,
  };
}

/** The choice an author has when the draft was saved elsewhere, and whether editing waits for it. */
function useConflictChoice(
  viewed: ReturnType<typeof useViewedDraft>,
  autosave: DraftAutosaving,
  isAutosaved: boolean,
) {
  const { view, resolve } = autosave;
  const [closed, setClosed] = useState<FormDraft>();
  const isUnreplayable = view?.status === "recovery";
  const isPaused = isUnreplayable || view?.status === "conflict";
  const review = () => setClosed(undefined);
  if (!isAutosaved)
    return {
      isPaused,
      conflict: {
        isOpen: viewed.conflict !== undefined,
        isUnreplayable,
        theirs: viewed.conflict,
        problem: undefined,
        mineAt: undefined,
        theirsAt: changedAt(viewed.conflict),
        close: () => viewed.settle(false),
        review,
        loadTheirs: () => viewed.settle(true),
        /** Nothing of one's own can be saved here. */
        keepMine: undefined,
      },
    };
  return {
    isPaused,
    conflict: {
      isOpen: isPaused && view?.head !== closed,
      isUnreplayable,
      theirs: view?.head,
      /** Why the last choice could not be carried out. */
      problem: isPaused ? view?.message : undefined,
      ...lastChanges(autosave),
      close: () => setClosed(view?.head),
      review,
      loadTheirs: () => void resolve(false),
      keepMine: () => void resolve(true),
    },
  };
}

type EditedDraft = {
  controller: DraftAutosaving["controller"];
  viewed: ReturnType<typeof useViewedDraft>;
  /** The draft as last saved from, or loaded into, this designer. */
  latest: RefObject<FormDraft>;
};

/** Reads the draft as saved now; it rejects when that fails, and a page older than the Hub never can. */
function useDraftRead(
  owner: DesignerOwner,
  controller: DraftAutosaving["controller"],
) {
  const onHubUpdated = useCallback(
    () => controller?.outdate(HUB_UPDATED),
    [controller],
  );
  const readDraft = useCallback(
    () =>
      readDraftAction(owner).catch((error) => {
        if (isHubUpdated(error)) onHubUpdated();
        throw error;
      }),
    [owner, onHubUpdated],
  );

  return { readDraft, onHubUpdated };
}

type ReadDraft = ReturnType<typeof useDraftRead>["readDraft"];

/** Another editor's save shows when the author comes back, unless it would close the JSON tab or replace an edit that is not queued. */
function useSavesElsewhere({
  autosave: { controller, blockedBy },
  scope,
  readDraft,
  isDialogOpen,
}: {
  autosave: DraftAutosaving;
  scope: string;
  readDraft: ReadDraft;
  isDialogOpen: RefObject<boolean>;
}) {
  const { isOnJsonTab } = useSurveyDesigner();
  const readAgain = useReadOnFocus(
    controller ? scope : null,
    readDraft,
    (read) => {
      const field = fieldInUse();
      const isHeld = isOnJsonTab || !!blockedBy || isDialogOpen.current;
      if (isHeld || Result.isError(read)) return;
      if (!field) return void controller?.refreshPublishedHead(read.value);
      // The same listener is only added once, however often the author comes back.
      field.addEventListener("blur", readAgain, { once: true });
    },
  );
}

/** What a publication did to this draft: made it live, or found that it had moved. */
function usePublicationResult(
  { controller, viewed, latest }: EditedDraft,
  readDraft: ReadDraft,
) {
  const { setHead, setConflict } = viewed;
  /** Reads what a publication changed, and returns the draft with it. `published` is the draft it made live, if it did. */
  const refresh = useCallback(
    async (published?: DraftObservation) => {
      const read = await readDraft().catch(() => undefined);
      // A save can have ended during the read: only the draft that was published is live.
      const own = latest.current;
      const isLive = !!published && sameObservation(published, own);
      const next = afterPublication(own, read, isLive);
      if (controller) await controller.refreshPublishedHead(next);
      else setHead(next);
      return next;
    },
    [readDraft, controller, latest, setHead],
  );

  const [movedAfterStart, setMovedAfterStart] = useState<FormDraft>();
  /** A publish found the draft moved. `mayFinish`: an earlier start of it may be running. */
  const onStale = useCallback(
    (head: FormDraft, mayFinish: boolean) => {
      setMovedAfterStart(mayFinish ? head : undefined);
      if (controller) controller.publicationConflict(head);
      else setConflict(head);
    },
    [controller, setConflict],
  );

  return { refresh, onStale, movedAfterStart };
}

/**
 * The draft an open designer works on: the version its canvas was read from or last saved as.
 * Edits save themselves; a page refresh changes neither the canvas nor that version, so a save can
 * never overwrite a draft the author has not seen.
 */
export function useFormDraft({
  formId,
  scope,
  opened,
  isDialogOpen,
  ...edited
}: FormDraftOptions) {
  const { canEdit } = edited;
  // A page refresh can come from another account; this tab stays with the one that opened it.
  const [owner] = useState(() => ({ formId, scope }));
  const viewed = useViewedDraft(owner.scope, opened);
  const autosave = useDraftAutosave(owner, { ...edited, page: opened });
  const { controller } = autosave;
  // A browser that cannot save shows the draft like someone who may not edit it.
  const isAutosaved = canEdit && !autosave.error;
  const { isPaused, conflict } = useConflictChoice(
    viewed,
    autosave,
    isAutosaved,
  );

  // Publish saves and then reads the new version before React renders again.
  const latest = useMemo(
    () => ({
      get current() {
        return controller?.savedHead ?? viewed.head;
      },
    }),
    [controller, viewed.head],
  );

  const { readDraft, onHubUpdated } = useDraftRead(owner, controller);
  useSavesElsewhere({
    autosave,
    scope: owner.scope,
    readDraft,
    isDialogOpen,
  });
  const { refresh, onStale, movedAfterStart } = usePublicationResult(
    { controller, viewed, latest },
    readDraft,
  );

  return {
    ...autosave,
    head: controller?.savedHead ?? viewed.head,
    latest,
    loaded: isAutosaved ? SHOWN_BY_AUTOSAVE : viewed.loaded,
    isPaused,
    isInert: isPaused || cannotEditYet(autosave),
    conflict: {
      ...conflict,
      mayFinish:
        !!movedAfterStart &&
        sameObservation(
          movedAfterStart,
          viewed.conflict ?? autosave.view?.head ?? opened,
        ),
    },
    onStale,
    onHubUpdated,
    readDraft,
    refresh,
    owner,
  };
}

export type OpenFormDraft = ReturnType<typeof useFormDraft>;
