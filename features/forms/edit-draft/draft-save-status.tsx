"use client";

import type { Route } from "next";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { SIGNIN_PATH } from "@/features/auth/infrastructure/auth-constants";
import type {
  DraftAutosave,
  DraftStatus,
  DraftView,
} from "@/lib/survey-features/draft-autosave/controller";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { downloadText } from "@/lib/utils/files-download";
import { reloadPage } from "@/lib/utils/reload-page";
import type { OpenFormDraft } from "./use-form-draft";

const LABELS: Record<DraftStatus, string> = {
  saved: "Saved",
  saving: "Saving…",
  invalid: "JSON has errors. Not saved",
  offline: "Not saved yet",
  auth: "Not saved",
  outdated: "Not saved",
  tooLarge: "Not saved",
  conflict: "Changed elsewhere. Editing paused",
  recovery: "Not saved. Editing paused",
  error: "Not saved",
};

type DownloadCopyProps = {
  controller: DraftAutosave;
  /** Queues what the JSON tab holds; the reason when it cannot, and the copy lacks it. */
  commitText: () => string | undefined;
};

function DownloadCopy({ controller, commitText }: Readonly<DownloadCopyProps>) {
  const download = () => {
    const problem = commitText();
    if (problem) toast.error(problem);
    downloadText(
      controller.onScreen,
      "local-form-draft.json",
      "application/json",
    );
  };
  return (
    <Button size="sm" variant="ghost" onClick={download}>
      Download my copy
    </Button>
  );
}

type StatusProps = {
  draft: Pick<
    OpenFormDraft,
    | "controller"
    | "view"
    | "error"
    | "finishing"
    | "blockedBy"
    | "isTyping"
    | "conflict"
  >;
  commitText: DownloadCopyProps["commitText"];
};

type ActionProps = DownloadCopyProps & { view: DraftView };

function RetryActions({ view, ...copy }: Readonly<ActionProps>) {
  if (!view.count) return null;
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => void copy.controller.resume()}
      >
        Retry
      </Button>
      <DownloadCopy {...copy} />
    </>
  );
}

function ReloadActions({ view, ...copy }: Readonly<ActionProps>) {
  return (
    <>
      {view.count > 0 && <DownloadCopy {...copy} />}
      <Button size="sm" variant="outline" onClick={reloadPage}>
        Reload page
      </Button>
    </>
  );
}

function StatusActions({
  draft: { controller, view, conflict },
  commitText,
}: Readonly<StatusProps>) {
  if (!controller || !view) return null;
  const copy = { controller, commitText };
  switch (view.status) {
    case "conflict":
    case "recovery":
      return (
        <Button size="sm" variant="outline" onClick={conflict.review}>
          Review
        </Button>
      );
    case "auth":
      return (
        <>
          {/* In a new tab, so this one keeps its edits and saves them when the author comes back. */}
          <Button size="sm" variant="outline" asChild>
            <Link href={SIGNIN_PATH as Route} target="_blank">
              Sign in
            </Link>
          </Button>
          <DownloadCopy {...copy} />
        </>
      );
    case "offline":
    case "error":
      return <RetryActions {...copy} view={view} />;
    case "tooLarge":
      return <DownloadCopy {...copy} />;
    case "outdated":
      return <ReloadActions {...copy} view={view} />;
    default:
      return view.isHeld ? <DownloadCopy {...copy} /> : null;
  }
}

function problemOf({ status, message, count }: DraftView) {
  if (status === "offline" && !message)
    return count ? "Offline. Not saved yet" : "Offline";
  if (status === "outdated" && !count) return message;
  const reason = status === "conflict" ? undefined : message;
  return [LABELS[status], reason].filter(Boolean).join(". ");
}

/** Said only where it matters: these edits are nowhere but in this tab. */
function unsettledText(view: DraftView) {
  const problem = problemOf(view);
  const isOnlyHere = view.count > 0 && !view.isKept;
  if (!isOnlyHere) return problem;
  return `${problem?.replace(/\.$/, "")}. Not kept on this device`;
}

/** How far the canvas is saved, when nothing is wrong. */
function settledText({ status, isHeld }: DraftView, isTyping: boolean) {
  if (isHeld) return "Waiting for Publish to start";
  const isUntaken = isTyping && status === "saved";
  return isUntaken ? "Not saved yet" : LABELS[status];
}

function useStatusText(
  view: DraftView,
  { blockedBy, isTyping }: StatusProps["draft"],
) {
  const { isJsonModified, hasJsonErrors } = useSurveyDesigner();
  const isSettled = view.status === "saved" || view.status === "saving";
  if (!isSettled) return unsettledText(view);
  if (blockedBy) return `Not saved. ${blockedBy}`;
  if (isJsonModified) return hasJsonErrors ? LABELS.invalid : LABELS.saving;
  return settledText(view, isTyping);
}

/** Draws the status itself, so more can be told about it where it stands. */
type FramedProps = StatusProps & {
  frame: (
    text: string,
    tone: { isSaved: boolean; isProblem: boolean },
  ) => ReactNode;
};

function StatusLine({
  draft,
  view,
  commitText,
  frame,
}: Readonly<FramedProps & { view: DraftView }>) {
  const text = useStatusText(view, draft) ?? "";
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground max-lg:has-[>:nth-child(2)]:basis-full">
      {frame(text, {
        isSaved: text === LABELS.saved,
        isProblem:
          text === LABELS.invalid ||
          !!draft.blockedBy ||
          (view.status !== "saved" && view.status !== "saving"),
      })}
      <StatusActions draft={draft} commitText={commitText} />
    </div>
  );
}

const SLOW_AFTER_MS = 10_000;

/** The designer waits for its last save; the author need not wait as long for a copy of it. */
function FinishingStatus(copy: Readonly<DownloadCopyProps>) {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground max-lg:basis-full">
      <output className="min-w-0">
        {isSlow
          ? "Your last save is taking longer than usual…"
          : "Finishing your last save…"}
      </output>
      {isSlow && <DownloadCopy {...copy} />}
    </div>
  );
}

/** Whether the author's edits have reached the draft, and the one step to take when they have not. */
export function DraftSaveStatus({
  draft,
  commitText,
  frame,
}: Readonly<FramedProps>) {
  if (draft.error)
    return <p className="text-sm text-muted-foreground max-lg:basis-full">
        {draft.error}
      </p>;
  if (draft.finishing)
    return (
      <FinishingStatus controller={draft.finishing} commitText={commitText} />
    );
  return draft.view ? (
    <StatusLine
      draft={draft}
      view={draft.view}
      commitText={commitText}
      frame={frame}
    />
  ) : null;
}
