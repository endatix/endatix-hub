"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  /** Whether opening the designer again now would lose something. */
  isBusy: () => boolean;
};

/** One opening of the designer; another `id` opens it again. */
type Opened = { id: number; draft: FormDraft; isWatching: boolean };

function firstOpened({
  scope,
  draft,
  editor,
  myUserId,
  canEdit,
}: SharedDraftOptions): Opened {
  // The browser's Back can show a page from before this tab's own last save.
  const isNewest = newestDraft(scope, draft) === draft;
  const isWatching = canEdit && isNewest && !!otherEditor(editor, myUserId);
  return { id: 0, draft, isWatching };
}

/**
 * Lets one author at a time edit a form, as far as they want that: the designer is read-only while
 * someone else saves the draft, until the author takes over. A save against an older draft is still
 * refused by the server, so this only keeps two authors from meeting there.
 */
export function useSharedDraft(options: SharedDraftOptions) {
  const { formId, scope, editor, myUserId, canEdit, isBusy } = options;
  const [opened, setOpened] = useState(() => firstOpened(options));
  const [other, setOther] = useState(() =>
    opened.isWatching ? otherEditor(editor, myUserId) : undefined,
  );
  const [isTakingOver, setIsTakingOver] = useState(false);
  const isSwitching = useRef(false);
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  /**
   * Opens the designer again on the newest draft. `false`: not now, because that would lose something.
   * A designer that is read-only holds nothing of the author's, so `anyway` is safe there.
   */
  const reopen = useCallback(
    async (isWatching: boolean, anyway = false) => {
      const mayNot = () => !anyway && isBusy();
      if (isSwitching.current || mayNot()) return false;
      isSwitching.current = true;
      const read = await readDraft({ formId, scope });
      isSwitching.current = false;
      // The author can have started something during the read.
      if (isGone.current || mayNot()) return false;
      if (Result.isError(read)) return read;
      setOpened(({ id }) => ({ id: id + 1, draft: read.value, isWatching }));
      return true;
    },
    [formId, scope, isBusy],
  );

  const receive = async (read: DraftEditor) => {
    if (isSwitching.current) return;
    const name = otherEditor(read, myUserId);
    if (opened.isWatching) {
      if (name) setOther(name);
      else if ((await reopen(false)) === true) setOther(undefined);
      return;
    }
    // Their saves until the author opened the draft for editing do not count.
    const isNews = BigInt(read.version) > BigInt(opened.draft.version);
    setOther(isNews ? name : undefined);
    if (isNews && name) await reopen(true);
  };
  useDraftEditor(formId, canEdit ? scope : null, (read) => void receive(read));

  const takeOver = async () => {
    if (isTakingOver) return;
    setIsTakingOver(true);
    const taken = await reopen(false, true);
    setIsTakingOver(false);
    if (taken === true) setOther(undefined);
    else if (taken) toast.error(taken.message);
  };

  return { opened, other, isTakingOver, takeOver };
}
