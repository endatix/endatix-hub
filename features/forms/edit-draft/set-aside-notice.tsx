"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  readSetAsideCopy,
  retryCopy,
  type SetAsideCopy,
} from "@/lib/survey-features/draft-autosave/draft-copies";
import { downloadText } from "@/lib/utils/files-download";
import { reloadPage } from "@/lib/utils/reload-page";
import { whenEdited } from "./when-edited";

const GONE = "That copy is no longer on this device.";
const NOT_READ =
  "Could not read the copy on this device. Try downloading it again.";
const SAVE_FIRST =
  "Trying again reloads the page, so save what is on screen first.";

const textOf = ({ reason, editedAt }: SetAsideCopy) =>
  reason === "newer"
    ? `A newer version of the Hub kept edits from ${whenEdited(editedAt)} on this device. This version cannot read them.`
    : `Your edits from ${whenEdited(editedAt)} are still on this device. The designer stopped while showing them, so they were not restored.`;

type SetAsideNoticeProps = {
  copy: SetAsideCopy;
  scope: string;
  /** Saves what is on screen; the reason when some of it is not saved. */
  save: () => Promise<string | undefined>;
  dismiss: (id: string) => void;
};

/** Downloads the copy, or has it restored by the page loaded next. */
function useSetAsideActions({
  copy,
  scope,
  save,
  dismiss,
}: SetAsideNoticeProps) {
  const [isTrying, setIsTrying] = useState(false);
  const download = async () => {
    try {
      const survey = await readSetAsideCopy(scope, copy.id);
      if (survey !== undefined)
        return downloadText(
          survey,
          "local-form-draft.json",
          "application/json",
        );
      toast.error(GONE);
      dismiss(copy.id);
    } catch {
      toast.error(NOT_READ);
    }
  };
  const tryAgain = async () => {
    setIsTrying(true);
    // An edit that stays unsaved would be the newest copy, and come back instead of this one.
    const problem = await save();
    if (problem) {
      toast.error(`${SAVE_FIRST} ${problem}`);
      setIsTrying(false);
      return;
    }
    retryCopy(scope, copy.id);
    reloadPage();
  };
  return { download, tryAgain, isTrying };
}

/** Edits on this device that only the author can bring back. */
export function SetAsideNotice(props: Readonly<SetAsideNoticeProps>) {
  const { copy, dismiss } = props;
  const { download, tryAgain, isTrying } = useSetAsideActions(props);
  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-4 py-2 text-sm">
      <output>{textOf(copy)}</output>
      <Button size="sm" variant="outline" onClick={() => void download()}>
        Download my copy
      </Button>
      {copy.reason === "crashed" && (
        <Button
          size="sm"
          variant="outline"
          disabled={isTrying}
          onClick={() => void tryAgain()}
        >
          Try again
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={() => dismiss(copy.id)}>
        Dismiss
      </Button>
    </div>
  );
}
