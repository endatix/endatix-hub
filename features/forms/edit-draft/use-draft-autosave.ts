"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { toast } from "@/components/ui/toast";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  DraftAutosave,
  DraftView,
} from "@/lib/survey-features/draft-autosave/controller";
import {
  canKeepCopies,
  type SetAsideCopy,
} from "@/lib/survey-features/draft-autosave/draft-copies";
import {
  attachCreatorJournal,
  type CreatorJournal,
} from "@/lib/survey-features/draft-autosave/creator-journal";
import {
  definitionSource,
  MissingQuestionTypesError,
  unbindDefinitionSource,
} from "@/lib/survey-features/survey-design/definition-source";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { showSurvey } from "@/lib/survey-features/survey-design/ui";
import { parseSurveyJson } from "@/lib/survey-js";
import { missingQuestionTypes } from "@/lib/survey-features/survey-design/missing-question-types";
import { Model } from "survey-core";
import type { DesignerOwner } from "./designer-access.server";
import { withDeviceCopy, type DeviceCopy } from "./device-copy";
import { newestDraft } from "./newest-draft";
import {
  earlierSave,
  openAutosave,
  type OpenAutosave,
  type RestoredEdits,
} from "./open-autosave";
import { useTypedText } from "./typing-on-canvas";

const LEFT_BEHIND =
  "Your last changes to the form did not reach the server and are lost.";
const STILL_HERE =
  "Your last changes to the form are not saved yet. This tab keeps them in the form's designer.";
const CANNOT_MATCH =
  "The last edit does not match the converted definition. Undo it, or reload to go back to the saved draft.";
const NOT_SAVED = "Your changes are not saved yet.";
export const PAUSED = "Choose which draft to keep first.";

const reasonOf = (error: unknown) =>
  error instanceof MissingQuestionTypesError ? error.message : CANNOT_MATCH;

/** The draft to edit, as the page read it. */
export type DraftToEdit = {
  page: FormDraft;
  canEdit: boolean;
  /** Named at sign-out, when this device has edits of it. */
  formName: string;
  /** Whether this device may keep a copy of the edits. */
  mayKeepCopies: boolean;
};

type Opened = {
  autosave?: OpenAutosave;
  controller?: DraftAutosave;
  restored?: RestoredEdits;
  setAside?: SetAsideCopy[];
  view?: DraftView;
  /** Why this browser cannot edit the draft at all. */
  error?: string;
  /** This tab left the draft moments ago and still saves it; editing waits, so the two never conflict. */
  finishing?: DraftAutosave;
};

const NOT_APPLIED =
  "The assistant's version was not applied. Choose which draft to keep, then ask again.";
const NOT_LOADED =
  "The assistant's version was not applied: it needs custom questions that are not loaded.";

const needsMissingQuestions = (creator: SurveyCreatorModel, survey: object) =>
  missingQuestionTypes(creator, new Model(survey).jsonErrors).length > 0;

/** Runs `open` once no earlier designer is saving this draft, and what it returned on cleanup. */
function afterEarlierSave(scope: string, open: () => (() => void) | void) {
  const earlier = earlierSave(scope)?.stopped;
  if (!earlier) return open();
  let isGone = false;
  let close: (() => void) | void;
  const start = () => {
    if (!isGone) close = open();
  };
  void earlier.then(start, start);
  return () => {
    isGone = true;
    close?.();
  };
}

/** Ends the autosave as its designer closes. */
function stopping(
  autosave: OpenAutosave,
  isLossTold: React.RefObject<boolean>,
) {
  return () => {
    void autosave.stop().then((isLeft) => {
      if (isLeft && !isLossTold.current) toast.error(STILL_HERE);
    });
  };
}

/** Opens the draft for editing. Without `canEdit` nothing is opened, so nothing can be saved. */
function useOpenedAutosave(
  owner: DesignerOwner,
  { canEdit, ...draft }: DraftToEdit,
) {
  const [opened, setOpened] = useState<Opened>(() => ({
    finishing: canEdit ? earlierSave(owner.scope)?.controller : undefined,
  }));
  const journal = useRef<CreatorJournal>(undefined);
  /** The canvas that closed last already said that something on it is lost. */
  const isLossTold = useRef(false);
  const forgetRestored = useCallback(
    () =>
      setOpened((last) => {
        if (last.autosave) last.autosave.restored = undefined;
        return { ...last, restored: undefined };
      }),
    [],
  );
  /** Without `id`: all of them. */
  const dismissSetAside = useCallback(
    (id?: string) =>
      setOpened((last) => {
        const setAside = id
          ? last.setAside?.filter((copy) => copy.id !== id)
          : [];
        if (last.autosave) last.autosave.setAside = setAside ?? [];
        return { ...last, setAside };
      }),
    [],
  );
  // A page refresh can bring another draft; the open canvas meets that through its next save.
  const [first] = useState({ owner, ...draft });
  useEffect(() => {
    if (!canEdit) return;
    const { owner, page, formName, mayKeepCopies } = first;
    const { scope } = owner;
    const bindings = {
      change: (view: DraftView) => setOpened((last) => ({ ...last, view })),
      load(json: string) {
        journal.current?.show(json);
        forgetRestored();
      },
    };
    const start = (open: () => OpenAutosave) => {
      try {
        const autosave = open();
        const { controller, restored, setAside } = autosave;
        setOpened((last) => ({
          ...last,
          autosave,
          controller,
          restored,
          setAside,
          finishing: undefined,
        }));
        return stopping(autosave, isLossTold);
      } catch (error) {
        setOpened({ error: (error as Error).message });
      }
    };
    return afterEarlierSave(scope, () => {
      // What this tab still has is newer than what it stored.
      const left = earlierSave(scope);
      if (left) return start(() => left.reopen(bindings));
      const head = newestDraft(scope, page);
      const startWith = (copy?: DeviceCopy) =>
        start(() => openAutosave(owner, head, bindings, copy));
      if (!mayKeepCopies || !canKeepCopies()) return startWith();
      return withDeviceCopy([scope, formName, head], startWith);
    });
  }, [first, canEdit, forgetRestored]);
  return { ...opened, journal, isLossTold, forgetRestored, dismissSetAside };
}

/** Connects a canvas to the autosave: shows the draft on it and records each edit. */
function useCanvasConnection(
  autosave: OpenAutosave | undefined,
  journal: React.RefObject<CreatorJournal | undefined>,
  isLossTold: React.RefObject<boolean>,
) {
  const [blockedBy, setBlockedBy] = useState<string>();
  const canvas = useRef<SurveyCreatorModel>(undefined);
  const typed = useTypedText(() => canvas.current);
  // Leaving and publishing ask before React renders the reason.
  const blocked = useRef<string>(undefined);
  const block = useCallback((reason: string | undefined) => {
    blocked.current = reason;
    setBlockedBy(reason);
  }, []);
  /** Neither over a canvas that lacks questions, nor bringing some that would be left out. */
  const wouldLeaveOutQuestions = useCallback((survey: object) => {
    const creator = canvas.current;
    if (!creator) return false;
    return (
      !!definitionSource(creator)?.missingTypes.length ||
      needsMissingQuestions(creator, survey)
    );
  }, []);
  const connect = useMemo(
    () =>
      autosave &&
      ((creator: SurveyCreatorModel) => {
        const { controller } = autosave;
        // A draft that does not parse opens empty, as it does with the page.
        const show = (json: string) => {
          showSurvey(creator, parseSurveyJson(json) ?? {});
          block(undefined);
        };
        isLossTold.current = false;
        autosave.onShowing();
        show(controller.onScreen);
        const attached = attachCreatorJournal(creator, controller, {
          show,
          wholeSurvey: () => definitionSource(creator)?.wholeSurvey(),
          onBlocked: (error) => block(error ? reasonOf(error) : undefined),
        });
        journal.current = attached;
        canvas.current = creator;
        autosave.onShown();
        return (isTextLost: boolean) => {
          journal.current = undefined;
          canvas.current = undefined;
          attached.detach();
          // Said now: another canvas may take long to open, or never do.
          isLossTold.current = isTextLost || !!blocked.current;
          if (isLossTold.current) toast.error(LEFT_BEHIND);
          unbindDefinitionSource(creator);
        };
      }),
    [autosave, journal, isLossTold, block],
  );
  return { connect, blockedBy, blocked, wouldLeaveOutQuestions, ...typed };
}

type RestoredOptions = Pick<Opened, "controller" | "restored"> & {
  journal: React.RefObject<CreatorJournal | undefined>;
  /** Whether the canvas holds work that is not queued. */
  isBlocked: () => boolean;
  forget: () => void;
};

/** What came back from this device, as long as nothing newer would be lost with its Undo. */
function useRestored({
  controller,
  restored,
  journal,
  isBlocked,
  forget,
}: RestoredOptions) {
  if (!controller || !restored) return undefined;
  const { editedAt, before, revision } = restored;
  const isUndoable = () =>
    controller.revision === revision && !controller.editingPaused;
  if (!isUndoable()) return undefined;
  return {
    editedAt,
    dismiss: forget,
    async undo() {
      // The canvas delivers an edit at the end of the current step.
      await Promise.resolve();
      if (isUndoable() && !isBlocked()) {
        controller.edit(before);
        journal.current?.show(before);
      }
      forget();
    },
  };
}

/** Saves an open designer's edits to the form's draft as the author works. */
export function useDraftAutosave(owner: DesignerOwner, draft: DraftToEdit) {
  const { canEdit } = draft;
  const {
    autosave,
    controller,
    view,
    error,
    finishing,
    restored,
    forgetRestored,
    setAside,
    dismissSetAside,
    journal,
    isLossTold,
  } = useOpenedAutosave(owner, draft);
  const {
    connect,
    blockedBy,
    blocked,
    isTyping,
    isTypingNow,
    wouldLeaveOutQuestions,
  } = useCanvasConnection(autosave, journal, isLossTold);
  const { isJsonModified, hasJsonErrors } = useSurveyDesigner();
  const [textProblem, setTextProblem] = useState<string>();
  const isTextBlocked = isJsonModified && !hasJsonErrors;

  /** Queues a survey that is not on the canvas yet, such as the JSON tab's text; `false` while editing is paused. */
  const record = useCallback(
    (survey: object) => {
      if (!controller || controller.editingPaused) return false;
      controller.edit(JSON.stringify(survey));
      return true;
    },
    [controller],
  );

  /** Puts another version on the canvas and saves it, or says why not. */
  const load = useCallback(
    (survey: object) => {
      if (!journal.current || !controller || controller.editingPaused)
        return NOT_APPLIED;
      if (wouldLeaveOutQuestions(survey)) return NOT_LOADED;
      journal.current.load(JSON.stringify(survey));
    },
    [controller, journal, wouldLeaveOutQuestions],
  );

  /** Puts the draft on the canvas again, without saving: it shows more once more types are registered. */
  const reshow = useCallback(() => {
    if (controller) journal.current?.show(controller.onScreen);
  }, [controller, journal]);

  /** Saves a change that Creator does not announce. */
  const recordCanvas = useCallback(() => journal.current?.sync(), [journal]);

  /**
   * Sends the edits made until now; the reason when some of it did not reach the server. With `hold`,
   * the edits made after that wait for the controller's `release`.
   */
  const flush = useCallback(
    async ({ hold = false } = {}): Promise<string | undefined> => {
      // The canvas delivers an edit at the end of the current step.
      await Promise.resolve();
      if (!controller) return blocked.current;
      if (hold) controller.hold();
      const isSaved = await controller.saveSoFar();
      if (controller.editingPaused) return PAUSED;
      if (blocked.current) return blocked.current;
      return isSaved ? undefined : (controller.refusal ?? NOT_SAVED);
    },
    [controller, blocked],
  );

  /** Whether the canvas holds a blocked edit or text being typed, also before React renders it. */
  const isBlocked = useCallback(
    () => !!blocked.current || isTypingNow(),
    [blocked, isTypingNow],
  );

  /** Settles a conflict: this canvas replaces the other draft, or shows it. */
  const resolve = useCallback(
    async (keepMine: boolean) => controller?.resolve(keepMine),
    [controller],
  );

  const notice = useRestored({
    controller,
    restored,
    journal,
    isBlocked,
    forget: forgetRestored,
  });
  const isUntouched = !isTyping && !isJsonModified && !blockedBy;

  return {
    controller,
    view,
    error,
    /** An earlier save is on its way, or this device is still asked for its copy. */
    isFinishing: canEdit && !controller && !error,
    /** The autosave that still sends the last save. */
    finishing,
    connect,
    /** Why an edit on screen cannot be saved. */
    blockedBy: blockedBy ?? (isTextBlocked ? textProblem : undefined),
    isBlocked,
    /** A field on the canvas holds text that the Creator has not taken yet. */
    isTyping,
    /** Says why the JSON tab's text cannot be saved, or that it can (`undefined`). */
    reportText: setTextProblem,
    record,
    recordCanvas,
    reshow,
    load,
    flush,
    resolve,
    /** Edits on this device that only the author can bring back. */
    setAside,
    dismissSetAside,
    /** Edits that came back from this device. */
    restored: isUntouched ? notice : undefined,
  };
}

export type DraftAutosaving = ReturnType<typeof useDraftAutosave>;
