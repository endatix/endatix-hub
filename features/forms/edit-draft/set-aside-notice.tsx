"use client";

import type { ShowText } from "./text-keeper";
import dynamic from "next/dynamic";
import { type ComponentProps, useState, useSyncExternalStore } from "react";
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
function atReload(mark: () => void, unmounted: AbortSignal) {
  const armed = new AbortController();
  const disarm = () => armed.abort();
  const { signal } = armed;
  window.addEventListener("pagehide", mark, { once: true, signal });
  // Only a browser that asks can be turned down, and the author then goes on with the page.
  const stayed = (asked: Event) => {
    if (!asked.defaultPrevented) return;
    for (const type of ["pointerdown", "keydown"])
      window.addEventListener(type, disarm, { capture: true, signal });
  };
  // Read once every listener has spoken: a guard can listen after this one.
  const watch = (asked: Event) => setTimeout(stayed, 0, asked);
  window.addEventListener("beforeunload", watch, { signal });
  unmounted.addEventListener("abort", disarm, { signal });
  setTimeout(disarm, RELOAD_WITHIN_MS);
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

async function downloadCopy({ copy, scope, dismiss }: SetAsideNoticeProps) {
  const survey = await readSetAsideCopy(scope, copy.id);
  if (survey !== undefined)
    return downloadText(survey, "local-form-draft.json", "application/json");
  toast.error(GONE);
  dismiss(copy.id);
}

/** Saves what is on screen, and says why the page cannot be reloaded, if it cannot. */
async function whyNotReload({ copy, scope, save }: SetAsideNoticeProps) {
  if (!(await isSetAside(scope, copy.id))) return NOT_NOW;
  // Saved last: an edit made during an earlier wait would be left behind.
  const isSaved = await inTime(save(), SAVED_WITHIN_MS, false).catch(
    () => false,
  );
  return isSaved ? undefined : SAVE_FIRST;
}

/** Saves, then has the copy restored by the page loaded next. */
async function restoreByReload(
  props: SetAsideNoticeProps,
  signal: () => AbortSignal,
) {
  const problem = await whyNotReload(props);
  if (problem) {
    toast.error(problem);
    return;
  }
  if (signal().aborted) return;
  atReload(() => retryCopy(props.scope, props.copy.id), signal());
  reloadPage();
}

/** An action and whether it is still going; a failed one says that storage did not answer. */
function useStorageAction(action: () => Promise<void>) {
  const [isPending, setIsPending] = useState(false);
  const run = async () => {
    setIsPending(true);
    try {
      await action();
    } catch {
      toast.error(NOT_READ);
    } finally {
      setIsPending(false);
    }
  };
  return { isPending, run: () => void run() };
}

function TryAgainButton(props: Readonly<SetAsideNoticeProps>) {
  const signal = useUnmountSignal();
  const { isPending, run } = useStorageAction(() =>
    restoreByReload(props, signal),
  );
  return (
    <Button size="sm" variant="outline" disabled={isPending} onClick={run}>
      Try again
    </Button>
  );
}

function SetAsideButtons(props: Readonly<SetAsideNoticeProps>) {
  const { copy, dismiss } = props;
  // Apart from Try again, so that a save that hangs never holds this back.
  const { isPending, run } = useStorageAction(() => downloadCopy(props));
  return (
    <>
      <Button size="sm" variant="outline" disabled={isPending} onClick={run}>
        Download my copy
      </Button>
      {copy.reason === "crashed" && <TryAgainButton {...props} />}
      <Button size="sm" variant="ghost" onClick={() => dismiss(copy.id)}>
        Dismiss
      </Button>
    </>
  );
}

/** Edits on this device that only the author can bring back. */
export function SetAsideNotice(props: Readonly<SetAsideNoticeProps>) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-4 py-2 text-sm">
      <output>{textOf(props.copy)}</output>
      <SetAsideButtons {...props} />
    </div>
  );
}

/**
 * Rarely shown, so it stays out of the designer's first load. `loading` gives it a Suspense boundary of
 * its own: without one the whole designer is hidden while the code arrives, and takes that for leaving.
 */
const KeptTextNotice = dynamic(
  () => import("./kept-text-notice").then((notice) => notice.KeptTextNotice),
  { loading: () => null },
);

type RecoveryNoticesProps = {
  draft: OpenFormDraft;
  save: SetAsideNoticeProps["save"];
  openText: ShowText;
};

/** JSON text that was not saved, then what of the canvas was restored or could not be. */
export function RecoveryNotices({
  draft,
  save,
  openText,
}: Readonly<RecoveryNoticesProps>) {
  const { keptText } = draft;
  return (
    <>
      {keptText && <KeptTextOffer keeper={keptText} openText={openText} />}
      <CopyNotices draft={draft} save={save} />
    </>
  );
}

/** Asks for the notice's code only once there is a text to offer. */
function KeptTextOffer(props: Readonly<ComponentProps<typeof KeptTextNotice>>) {
  const { subscribe, offer } = props.keeper;
  const kept = useSyncExternalStore(subscribe, offer, offer);
  return kept && <KeptTextNotice {...props} />;
}

function CopyNotices({
  draft: { restored, setAside, owner, dismissSetAside },
  save,
}: Readonly<Pick<RecoveryNoticesProps, "draft" | "save">>) {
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
