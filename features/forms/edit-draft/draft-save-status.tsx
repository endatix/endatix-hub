"use client";

import Link from "next/link";
import type { Route } from "next";
import { Button } from "@/components/ui/button";
import { SIGNIN_PATH } from "@/features/auth/infrastructure/auth-constants";
import type { DraftStatus } from "@/lib/survey-features/draft-autosave/controller";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { downloadLocalCopy } from "./draft-resolution";
import type { DraftSession } from "./draft-session";

const LABELS: Record<DraftStatus, string> = {
  saved: "Saved",
  saving: "Saving…",
  invalid: "Invalid JSON",
  unkept: "Not kept on this device",
  offline: "Offline. Not saved yet",
  auth: "Signed out. Not saved yet",
  conflict: "Changed elsewhere. Editing paused",
  recovery: "Unsaved changes found",
  error: "Not saved",
};

function useStatusLabel({ view }: DraftSession) {
  const { isJsonModified, hasJsonErrors } = useSurveyDesigner();
  if (view.status === "offline" && !view.count) return "Offline";
  if (view.status !== "saved" && view.status !== "saving")
    return LABELS[view.status];
  if (hasJsonErrors) return "Invalid JSON. Not saved";
  if (isJsonModified) return "JSON edits save when you leave this tab";
  return LABELS[view.status];
}

function StatusActions({ session }: Readonly<{ session: DraftSession }>) {
  const { controller, view, review } = session;
  if (view.status === "conflict") {
    return (
      <Button size="sm" variant="outline" onClick={review}>
        Review
      </Button>
    );
  }
  // In a new tab, so this one keeps its edits and saves them when the author comes back.
  if (view.status === "auth") {
    return (
      <Button size="sm" variant="outline" asChild>
        <Link href={SIGNIN_PATH as Route} target="_blank">
          Sign in
        </Link>
      </Button>
    );
  }
  if (view.status !== "error") return null;
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => void controller.resume()}
      >
        Retry
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => downloadLocalCopy(controller)}
      >
        Download my copy
      </Button>
    </>
  );
}

/** Whether the author's edits have reached the server, and the one step to take when they have not. */
export function DraftSaveStatus({
  session,
}: Readonly<{ session: DraftSession }>) {
  const label = useStatusLabel(session);
  const { status, message } = session.view;
  const reason = status === "error" ? message : undefined;
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
      <output className="min-w-0">
        {label}
        {reason && `. ${reason}`}
      </output>
      <StatusActions session={session} />
    </div>
  );
}
