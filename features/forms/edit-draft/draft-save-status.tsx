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

type CommitText = {
  /** Queues what the JSON tab holds; the reason when it cannot, and the copy lacks it. */
  commitText: () => string | undefined;
};

type StatusProps = CommitText & {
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
};

/** A step the author can take about a draft that is not saved: a button, or a menu item on a phone. */
export type SaveAction = {
  label: string;
  run?: () => void;
  /** Opens in a new tab, so this one keeps its edits and saves them when the author comes back. */
  href?: string;
};

const downloadCopy = (
  controller: DraftAutosave,
  commitText: CommitText["commitText"],
): SaveAction => ({
  label: "Download my copy",
  run: () => {
    const problem = commitText();
    if (problem) toast.error(problem);
    downloadText(
      controller.onScreen,
      "local-form-draft.json",
      "application/json",
    );
  },
});

type DraftSteps = {
  resume: () => void;
  review: () => void;
  copy: SaveAction;
};

function actionsFor(
  { status, count, isHeld }: DraftView,
  { resume, review, copy }: DraftSteps,
): SaveAction[] {
  const reload = { label: "Reload page", run: reloadPage };
  const retry = { label: "Retry", run: resume };
  switch (status) {
    case "conflict":
    case "recovery":
      return [{ label: "Review", run: review }];
    case "auth":
      return [{ label: "Sign in", href: SIGNIN_PATH }, copy];
    case "offline":
    case "error":
      return count ? [retry, copy] : [];
    case "tooLarge":
      return [copy];
    case "outdated":
      // The copy is of edits the draft does not have.
      return count ? [copy, reload] : [reload];
    default:
      return isHeld ? [copy] : [];
  }
}

export function saveActions({
  draft: { controller, view, conflict, finishing },
  commitText,
}: Readonly<StatusProps>): SaveAction[] {
  if (finishing) return [downloadCopy(finishing, commitText)];
  if (!controller || !view) return [];
  const copy = downloadCopy(controller, commitText);
  const resume = () => void controller.resume();
  return actionsFor(view, { resume, review: conflict.review, copy });
}

function ActionButton({ label, run, href }: Readonly<SaveAction>) {
  return (
    <Button
      size="sm"
      variant={label === "Download my copy" ? "ghost" : "outline"}
      asChild={href !== undefined}
      onClick={run}
    >
      {href === undefined ? (
        label
      ) : (
        <Link href={href as Route} target="_blank">
          {label}
        </Link>
      )}
    </Button>
  );
}

/** On a phone these are in the header's menu. */
function StatusActions({ actions }: Readonly<{ actions: SaveAction[] }>) {
  // No empty wrapper: a second child of the status gives it its own line between md and lg.
  if (!actions.length) return null;
  return (
    <span className="contents max-md:hidden">
      {actions.map((action) => (
        <ActionButton key={action.label} {...action} />
      ))}
    </span>
  );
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
  view: DraftView | undefined,
  { blockedBy, isTyping }: StatusProps["draft"],
) {
  const { isJsonModified, hasJsonErrors } = useSurveyDesigner();
  if (!view) return undefined;
  const isSettled = view.status === "saved" || view.status === "saving";
  if (!isSettled) return unsettledText(view);
  if (blockedBy) return `Not saved. ${blockedBy}`;
  if (isJsonModified) return hasJsonErrors ? LABELS.invalid : LABELS.saving;
  return settledText(view, isTyping);
}

/** Why the draft cannot be called saved, in the words of the header; `undefined` once it can. */
export function useUnsavedText(draft: StatusProps["draft"]) {
  const text = useStatusText(draft.view, draft);
  if (draft.error) return draft.error;
  if (draft.finishing) return "Finishing your last save…";
  return text === LABELS.saved ? undefined : text;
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
    <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground max-md:max-w-full max-md:text-xs md:max-lg:has-[>:nth-child(2)]:basis-full">
      {frame(text, {
        isSaved: text === LABELS.saved,
        isProblem:
          text === LABELS.invalid ||
          !!draft.blockedBy ||
          (view.status !== "saved" && view.status !== "saving"),
      })}
      <StatusActions actions={saveActions({ draft, commitText })} />
    </div>
  );
}

const SLOW_AFTER_MS = 10_000;

/** The designer waits for its last save; the author need not wait as long for a copy of it. */
function FinishingStatus({
  controller,
  commitText,
}: Readonly<CommitText & { controller: DraftAutosave }>) {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground max-md:px-1 max-md:text-xs md:max-lg:basis-full">
      <output className="min-w-0 max-md:line-clamp-2 max-md:leading-tight">
        {isSlow
          ? "Your last save is taking longer than usual…"
          : "Finishing your last save…"}
      </output>
      {isSlow && (
        <StatusActions actions={[downloadCopy(controller, commitText)]} />
      )}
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
    return (
      <p className="text-sm text-muted-foreground max-md:line-clamp-2 max-md:w-full max-md:px-1 max-md:text-xs max-md:leading-tight md:max-lg:basis-full">
        {draft.error}
      </p>
    );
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
