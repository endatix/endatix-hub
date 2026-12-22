"use client";

import type { Route } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SIGNIN_PATH } from "@/features/auth/infrastructure/auth-constants";
import type {
  DraftAutosave,
  DraftStatus,
  DraftView,
} from "@/lib/survey-features/draft-autosave/controller";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { downloadText } from "@/lib/utils/files-download";
import type { OpenFormDraft } from "./use-form-draft";

const LABELS: Record<DraftStatus, string> = {
  saved: "Saved",
  saving: "Saving…",
  invalid: "Invalid JSON. Not saved",
  unkept: "Not kept on this device",
  offline: "Not saved yet",
  auth: "Not saved",
  conflict: "Changed elsewhere. Editing paused",
  recovery: "Not saved. Editing paused",
  error: "Not saved",
};

function DownloadCopy({ controller }: Readonly<{ controller: DraftAutosave }>) {
  const download = () =>
    downloadText(
      controller.localDocument,
      "local-form-draft.json",
      "application/json",
    );
  return (
    <Button size="sm" variant="ghost" onClick={download}>
      Download my copy
    </Button>
  );
}

type StatusProps = {
  draft: Pick<
    OpenFormDraft,
    "controller" | "view" | "error" | "isFinishing" | "blockedBy" | "conflict"
  >;
};

function StatusActions({
  draft: { controller, view, conflict },
}: Readonly<StatusProps>) {
  if (!controller || !view) return null;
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
          <DownloadCopy controller={controller} />
        </>
      );
    case "offline":
    case "error":
      if (!view.count) return null;
      return (
        <>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void controller.resume()}
          >
            Retry
          </Button>
          <DownloadCopy controller={controller} />
        </>
      );
    default:
      return null;
  }
}

function useStatusText(view: DraftView, blockedBy: string | undefined) {
  const { isJsonModified, hasJsonErrors } = useSurveyDesigner();
  const isSettled = view.status === "saved" || view.status === "saving";
  if (!isSettled) {
    if (view.status === "offline" && !view.message)
      return view.count ? "Offline. Not saved yet" : "Offline";
    const reason = view.status === "conflict" ? undefined : view.message;
    return [LABELS[view.status], reason].filter(Boolean).join(". ");
  }
  if (blockedBy) return `Not saved. ${blockedBy}`;
  if (isJsonModified) return hasJsonErrors ? LABELS.invalid : LABELS.saving;
  return LABELS[view.status];
}

function StatusLine({
  draft,
  view,
}: Readonly<StatusProps & { view: DraftView }>) {
  const text = useStatusText(view, draft.blockedBy);
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
      <output className="min-w-0">{text}</output>
      <StatusActions draft={draft} />
    </div>
  );
}

/** Whether the author's edits have reached the draft, and the one step to take when they have not. */
export function DraftSaveStatus({ draft }: Readonly<StatusProps>) {
  if (draft.error)
    return <p className="text-sm text-muted-foreground">{draft.error}</p>;
  if (draft.isFinishing)
    return (
      <output className="text-sm text-muted-foreground">
        Finishing your last save…
      </output>
    );
  return draft.view ? <StatusLine draft={draft} view={draft.view} /> : null;
}
