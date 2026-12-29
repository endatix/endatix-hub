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
import { inTime } from "@/lib/utils/in-time";
import { reloadPage } from "@/lib/utils/reload-page";
import { useUnmountSignal } from "../publish-form/use-unmount-signal";
import { RestoredNotice } from "./restored-notice";
import type { OpenFormDraft } from "./use-form-draft";
import { whenEdited } from "./when-edited";

const GONE = "That copy is no longer on this device.";
const NOT_NOW =
  "That copy cannot be tried right now. Another tab may have it open.";
const NOT_READ = "This browser's storage did not answer. Try again.";
const SAVE_FIRST =
  "Trying again reloads the page. Save what is on screen first, theme changes included.";
/** A slow server answers the reload only after this long at worst. */
const RELOAD_WITHIN_MS = 60_000;
/** As leaving the designer waits for its last save. */
const SAVED_WITHIN_MS = 5_000;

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
  const [isTrying, setIsTrying] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const signal = useUnmountSignal();
  const download = async () => {
    const survey = await readSetAsideCopy(scope, copy.id);
    if (survey !== undefined)
      return downloadText(survey, "local-form-draft.json", "application/json");
    toast.error(GONE);
    dismiss(copy.id);
  };
  const tryAgain = async () => {
    const isSaved = await inTime(save(), SAVED_WITHIN_MS, false).catch(
      () => false,
    );
    if (!isSaved) return void toast.error(SAVE_FIRST);
    if (!(await isSetAside(scope, copy.id))) return void toast.error(NOT_NOW);
    if (signal().aborted) return;
    atReload(() => retryCopy(scope, copy.id));
    reloadPage();
  };
  // Apart, so that a save that hangs never holds back the download.
  const run =
    (setIsPending: (is: boolean) => void, action: () => Promise<unknown>) =>
    async () => {
      setIsPending(true);
      try {
        await action();
      } catch {
        toast.error(NOT_READ);
      } finally {
        setIsPending(false);
      }
    };
  return {
    download: run(setIsReading, download),
    tryAgain: run(setIsTrying, tryAgain),
    isReading,
    isTrying,
  };
}

/** Edits on this device that only the author can bring back. */
export function SetAsideNotice(props: Readonly<SetAsideNoticeProps>) {
  const { copy, dismiss } = props;
  const { download, tryAgain, isReading, isTrying } = useSetAsideActions(props);
  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-4 py-2 text-sm">
      <output>{textOf(copy)}</output>
      <Button
        size="sm"
        variant="outline"
        disabled={isReading}
        onClick={() => void download()}
      >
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

/** What an earlier visit left on this device: what was restored, and what could not be. */
export function RecoveryNotices({
  draft: { restored, setAside, owner, dismissSetAside },
  save,
}: Readonly<{ draft: OpenFormDraft; save: SetAsideNoticeProps["save"] }>) {
  return (
    <>
      {restored && <RestoredNotice {...restored} />}
      {setAside?.map((copy) => (
        <SetAsideNotice
          key={copy.id}
          copy={copy}
          scope={owner.scope}
          save={save}
          dismiss={dismissSetAside}
        />
      ))}
    </>
  );
}
