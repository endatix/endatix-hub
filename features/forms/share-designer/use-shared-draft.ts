"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import { toast } from "@/components/ui/toast";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { Result } from "@/lib/result";
import { HUB_UPDATED, isHubUpdated } from "@/lib/utils/hub-updated";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { otherEditor, type DraftEditor } from "../edit-draft/draft-editor";
import { newestDraft } from "../edit-draft/newest-draft";
import { readDraftAction } from "../edit-draft/read-draft.action";
import { useDraftEditor } from "./use-draft-editor";

const NOT_READ = "Could not read the saved draft. Try again.";
const PUBLISHING = Result.error("Wait until the publication has ended.");

const readDraft = (owner: DesignerOwner) =>
  readDraftAction(owner).catch((error) =>
    Result.error<FormDraft>(isHubUpdated(error) ? HUB_UPDATED : NOT_READ),
  );

type SharedDraftOptions = DesignerOwner & {
  draft: FormDraft;
  /** Who saved `draft`, as the page read it. */
  editor: DraftEditor;
  myUserId: string | undefined;
  canEdit: boolean;
  /** Whether the author publishes now, which a read-only designer allows. */
  publishingRef: RefObject<boolean | null>;
};

/** One opening of the designer; another `id` opens it again. */
type Opened = { id: number; draft: FormDraft; isWatching: boolean };

function firstOpened(options: SharedDraftOptions): Opened {
  const { scope, draft, editor, myUserId, canEdit } = options;
  // The browser's Back can show a page from before this tab's own last save.
  const isNewest = newestDraft(scope, draft) === draft;
  const isWatching = canEdit && isNewest && !!otherEditor(editor, myUserId);
  return { id: 0, draft, isWatching };
}

/**
 * The designer opens read-only while someone else saves the draft, until they stop or the author takes
 * over. Once it can be edited it stays so, because closing it could lose what the author has started:
 * from then on the author is only told. The server still refuses a save against an older draft.
 */
export function useSharedDraft(options: SharedDraftOptions) {
  const { formId, scope, editor, myUserId, canEdit, publishingRef } = options;
  const [opened, setOpened] = useState(() => firstOpened(options));
  const [other, setOther] = useState(() =>
    opened.isWatching ? otherEditor(editor, myUserId) : undefined,
  );
  const [isTakingOver, setIsTakingOver] = useState(false);
  const opening = useRef<ReturnType<typeof readDraft>>(null);

  /** Opens the newest draft for editing. Two calls at once share one read and its answer. */
  const openForEditing = useCallback(async () => {
    if (publishingRef.current) return PUBLISHING;
    const reading = (opening.current ??= readDraft({ formId, scope }));
    const read = await reading;
    const isFirst = opening.current === reading;
    if (isFirst) opening.current = null;
    // The author can have started to publish during the read.
    if (publishingRef.current) return PUBLISHING;
    if (Result.isError(read)) return read;
    if (isFirst) {
      setOpened(({ id }) => ({
        id: id + 1,
        draft: read.value,
        isWatching: false,
      }));
      setOther(undefined);
    }
    return read;
  }, [formId, scope, publishingRef]);

  const receive = (read: DraftEditor) => {
    const name = otherEditor(read, myUserId);
    if (opened.isWatching) {
      setOther(name);
      // When it fails, the next check tries again, and the author can too.
      if (!name) void openForEditing();
      return;
    }
    // Their saves until the author opened the draft for editing do not count.
    const isNews = BigInt(read.version) > BigInt(opened.draft.version);
    setOther(isNews ? name : undefined);
  };
  useDraftEditor(formId, canEdit ? scope : null, receive);

  const takeOver = async () => {
    if (isTakingOver) return;
    setIsTakingOver(true);
    const read = await openForEditing();
    setIsTakingOver(false);
    if (Result.isError(read)) toast.error(read.message);
  };

  return { opened, other, isTakingOver, takeOver };
}
