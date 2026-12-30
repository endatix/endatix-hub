"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { toast } from "@/components/ui/toast";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import {
  canKeepCopies,
  hasKeptEdits,
} from "@/lib/survey-features/draft-autosave/draft-copies";
import { Result } from "@/lib/result";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import { inTime } from "@/lib/utils/in-time";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { otherEditor, type DraftEditor } from "../edit-draft/draft-editor";
import { newestDraft } from "../edit-draft/newest-draft";
import { earlierSave } from "../edit-draft/open-autosave";
import { readDraftAction } from "../edit-draft/read-draft.action";
import { SENT_WITHIN_MS } from "../edit-draft/time-limits";
import { useDraftEditor } from "./use-draft-editor";

const NOT_READ = "Could not read the saved draft. Try again.";
const PUBLISHING = Result.error("Wait until the publication has ended.");

/** An answer that never comes must not keep Take over waiting. */
const readDraft = (owner: DesignerOwner) =>
  inTime(
    readDraftAction(owner).catch((error) =>
      Result.error<FormDraft>(isHubUpdated(error) ? HUB_UPDATED : NOT_READ),
    ),
    SENT_WITHIN_MS,
    Result.error<FormDraft>(NOT_READ),
  );

type SharedDraftOptions = DesignerOwner & {
  draft: FormDraft;
  /** Who saved `draft`, as the page read it. */
  editor: DraftEditor;
  myUserId: string | undefined;
  canEdit: boolean;
  mayKeepCopies: boolean;
  /** Whether the author publishes now, which a read-only designer allows. */
  publishingRef: RefObject<boolean | null>;
};

/** One opening of the designer; another `id` opens it again. */
type Opened = {
  id: number;
  draft: FormDraft;
  isWatching: boolean;
  /** Saves up to this version are not reported: the author opened the draft knowing of them. */
  since?: string;
};

/** Who else was editing when the page was read. */
function nameAtOpen(options: SharedDraftOptions) {
  const { scope, draft, editor, myUserId, canEdit } = options;
  // The browser's Back can show a page from before this tab's own last save.
  const isNewest = newestDraft(scope, draft) === draft;
  return canEdit && isNewest ? otherEditor(editor, myUserId) : undefined;
}

function firstOpened(options: SharedDraftOptions): Opened {
  const { scope, draft } = options;
  // This tab's unsaved edits are only saved by a designer that can be edited.
  const isWatching = !!nameAtOpen(options) && !earlierSave(scope);
  return { id: 0, draft, isWatching };
}

/** Whether this device has edits for a designer that opened read-only, which only an editable one shows. */
function useKeptEdits(
  { scope, mayKeepCopies }: SharedDraftOptions,
  opened: RefObject<Opened>,
  openForEditing: () => Promise<unknown>,
  /** Set once found, for who opens the designer and who reports the others. */
  hasKept: RefObject<boolean>,
) {
  useEffect(() => {
    const { isWatching, draft } = opened.current;
    if (!isWatching || !mayKeepCopies || !canKeepCopies()) return;
    let isGone = false;
    void hasKeptEdits(scope, draft.jsonData).then((found) => {
      if (isGone || !found) return;
      hasKept.current = true;
      void openForEditing();
    });
    return () => {
      isGone = true;
    };
  }, [scope, mayKeepCopies, opened, openForEditing, hasKept]);
}

/**
 * The designer opens read-only while someone else saves the draft, until they stop or the author takes
 * over. It does not when this tab or device has edits of the author's: only an editable one shows them. Once it can be edited it stays so, because closing it could lose what the author has started:
 * from then on the author is only told. The server still refuses a save against an older draft.
 */
export function useSharedDraft(options: SharedDraftOptions) {
  const { myUserId, canEdit, publishingRef } = options;
  // The account that opened the page: a page read again must not change who the designer asks for.
  const [owner] = useState<DesignerOwner>(() => ({
    formId: options.formId,
    scope: options.scope,
  }));
  const [opened, setOpened] = useState(() => firstOpened(options));
  // What is open now: a check can answer after Take over and before the next render.
  const openedRef = useRef(opened);
  const [other, setOther] = useState(() => nameAtOpen(options));
  const [isTakingOver, setIsTakingOver] = useState(false);
  /** Also before React renders `isTakingOver`. */
  const takingOver = useRef(false);
  const opening = useRef<ReturnType<typeof readDraft>>(null);
  const hasKept = useRef(false);

  /**
   * Opens the newest draft for editing, once: a designer that can be edited is never replaced.
   * Two calls at once share one read and its answer.
   */
  const openForEditing = useCallback(async () => {
    if (!openedRef.current.isWatching)
      return Result.success(openedRef.current.draft);
    if (publishingRef.current) return PUBLISHING;
    opening.current ??= readDraft(owner).finally(() => {
      opening.current = null;
    });
    const read = await opening.current;
    // The author can have started to publish during the read.
    if (publishingRef.current) return PUBLISHING;
    if (Result.isError(read)) return read;
    const { id, isWatching } = openedRef.current;
    if (isWatching) {
      // Opened for the edits kept here, the author has not seen who else is saving: keep saying it.
      const keepsName = hasKept.current && !takingOver.current;
      openedRef.current = {
        id: id + 1,
        draft: read.value,
        isWatching: false,
        since: keepsName ? undefined : read.value.version,
      };
      setOpened(openedRef.current);
      if (!keepsName) setOther(undefined);
    }
    return read;
  }, [owner, publishingRef]);
  useKeptEdits(options, openedRef, openForEditing, hasKept);

  const receive = (read: DraftEditor) => {
    const name = otherEditor(read, myUserId);
    const { isWatching, since } = openedRef.current;
    if (isWatching) {
      setOther(name);
      // When it fails, the next check tries again, and the author can too.
      if (!name || hasKept.current) void openForEditing();
      return;
    }
    const isNews = !since || BigInt(read.version) > BigInt(since);
    setOther(isNews ? name : undefined);
  };
  useDraftEditor(canEdit ? owner : null, receive);

  const takeOver = async () => {
    if (takingOver.current) return;
    takingOver.current = true;
    setIsTakingOver(true);
    const read = await openForEditing();
    takingOver.current = false;
    setIsTakingOver(false);
    if (Result.isError(read)) toast.error(read.message);
  };

  return { opened, other, isTakingOver, takeOver };
}
