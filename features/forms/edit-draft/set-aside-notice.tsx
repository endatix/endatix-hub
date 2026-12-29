"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  isSetAside,
  readSetAsideCopy,
  retryCopy,
  type SetAsideCopy,
} from "@/lib/survey-features/draft-autosave/draft-copies";
import { downloadText } from "@/lib/utils/files-download";
import { reloadPage } from "@/lib/utils/reload-page";
import { useUnmountSignal } from "../publish-form/use-unmount-signal";
import { whenEdited } from "./when-edited";

const GONE = "That copy is no longer on this device, or another tab has it.";
const NOT_READ = "This browser's storage did not answer. Try again.";
const SAVE_FIRST =
  "Trying again reloads the page. Save what is on screen first, theme changes included.";
/** Longer than a page takes to start unloading. */
const RELOAD_WITHIN_MS = 10_000;

/** A reload that does not happen must leave no mark for a later one to find. */
function atReload(mark: () => void) {
  window.addEventListener("pagehide", mark, { once: true });
  setTimeout(
    () => window.removeEventListener("pagehide", mark),
    RELOAD_WITHIN_MS,
  );
}

const textOf = ({ reason, editedAt }: SetAsideCopy) =>
  reason === "newer"
    ? `A newer version of the Hub kept edits from ${whenEdited(editedAt)} on this device. This version cannot read them.`
    : `Your edits from ${whenEdited(editedAt)} are still on this device. The designer stopped while showing them, so they were not restored.`;

type SetAsideNoticeProps = {
  copy: SetAsideCopy;
  scope: string;
  /** Saves what is on screen; `false` when leaving the page would still lose something. */
  save: () => Promise<boolean>;
  dismiss: (id: string) => void;
};

/** Downloads the copy, or has it restored by the page loaded next. */
function useSetAsideActions({
  copy,
  scope,
  save,
  dismiss,
}: SetAsideNoticeProps) {
  const [isBusy, setIsBusy] = useState(false);
  const signal = useUnmountSignal();
  const gone = () => {
    toast.error(GONE);
    dismiss(copy.id);
  };
  const download = async () => {
    const survey = await readSetAsideCopy(scope, copy.id);
    if (survey === undefined) return gone();
    downloadText(survey, "local-form-draft.json", "application/json");
  };
  const tryAgain = async () => {
    if (!(await save())) return void toast.error(SAVE_FIRST);
    if (!(await isSetAside(scope, copy.id))) return gone();
    if (signal().aborted) return;
    atReload(() => retryCopy(scope, copy.id));
    reloadPage();
  };
  const run = (action: () => Promise<unknown>) => async () => {
    setIsBusy(true);
    try {
      await action();
    } catch {
      toast.error(NOT_READ);
    } finally {
      setIsBusy(false);
    }
  };
  return { download: run(download), tryAgain: run(tryAgain), isBusy };
}

/** Edits on this device that only the author can bring back. */
export function SetAsideNotice(props: Readonly<SetAsideNoticeProps>) {
  const { copy, dismiss } = props;
  const { download, tryAgain, isBusy } = useSetAsideActions(props);
  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-4 py-2 text-sm">
      <output>{textOf(copy)}</output>
      <Button
        size="sm"
        variant="outline"
        disabled={isBusy}
        onClick={() => void download()}
      >
        Download my copy
      </Button>
      {copy.reason === "crashed" && (
        <Button
          size="sm"
          variant="outline"
          disabled={isBusy}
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
