"use client";

import type { ReactNode } from "react";
import { Spinner } from "@/components/loaders/spinner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FormPublication } from "@/lib/endatix-api/forms/publication-types";
import type { PublishForm, PublishView } from "../use-publish-form";
import { PublishFindings } from "./publish-findings";

type PublishDialogProps = {
  publishing: PublishForm;
  hasUnsavedChanges: boolean;
  isThemeUnsaved: boolean;
  /** The saved draft differs from the live form. */
  hasUnpublishedChanges: boolean;
};

const liveName = ({ definitionNumber }: FormPublication) =>
  definitionNumber ? `v${definitionNumber}` : "The draft";

function reviewTitle(view: PublishView & { step: "review" }) {
  return view.findings.some(({ blocking }) => blocking)
    ? "This draft can't be published yet"
    : "Review before publishing";
}

function titleOf(view: PublishView) {
  switch (view.step) {
    case "confirm":
      return "Publish this form?";
    case "publishing":
      return "Publishing the draft";
    case "review":
      return reviewTitle(view);
    case "live":
      return view.run.outcome === "unchanged"
        ? `${liveName(view.run)} was already live`
        : `${liveName(view.run)} is live`;
    case "overtaken":
      return "Your draft is not published yet";
    case "failed":
      return "The form was not published";
  }
}

function liveDescription(run: FormPublication, hasNewerChanges: boolean) {
  if (run.status === "failed")
    return "Respondents get this version, but some work after publishing did not finish.";
  return hasNewerChanges
    ? "Respondents get this version. The saved draft has newer changes that are not published."
    : "Respondents get this version.";
}

function descriptionOf(
  view: PublishView,
  { hasUnsavedChanges, hasUnpublishedChanges }: PublishDialogProps,
): ReactNode {
  switch (view.step) {
    case "confirm":
      return `${hasUnsavedChanges ? "Your unsaved changes are saved first. " : ""}Respondents then get this draft. Responses already started finish on the version they started on.`;
    case "publishing":
      return "Checking the draft and making it live. You can close this and keep working.";
    case "review":
      return "Nothing was published. The live form is unchanged.";
    case "live":
      return liveDescription(view.run, hasUnpublishedChanges);
    case "overtaken":
      return view.run.committedAt
        ? `${liveName(view.run)} went live from an earlier save of the draft while you were publishing.`
        : "Another publish of this form was running. It ended without publishing.";
    case "failed":
      return view.message;
  }
}

function ThemeNote({ isUnsaved }: Readonly<{ isUnsaved: boolean }>) {
  return (
    <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
      {isUnsaved
        ? "Your theme change is not saved, and publishing does not include it. Select Save to make it live."
        : "The theme is not part of publishing: a theme change is live as soon as you save it."}
    </p>
  );
}

function PublishSteps(props: Readonly<PublishDialogProps>) {
  const { publishing, isThemeUnsaved } = props;
  const { view, close, publish, publishAnyway } = publishing;
  switch (view.step) {
    case "review":
      return (
        <PublishFindings
          findings={view.findings}
          onCancel={close}
          onPublishAnyway={(accepted) =>
            void publishAnyway(view.draft, accepted)
          }
        />
      );
    case "publishing":
      return (
        <DialogFooter className="items-center">
          <Spinner size={20} className="mr-auto" />
          <Button variant="outline" onClick={close}>
            Close
          </Button>
        </DialogFooter>
      );
    case "live":
      return (
        <DialogFooter>
          <Button onClick={close}>Done</Button>
        </DialogFooter>
      );
    default:
      return (
        <>
          {view.step === "confirm" && <ThemeNote isUnsaved={isThemeUnsaved} />}
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button onClick={() => void publish()}>
              {view.step === "failed" ? "Try again" : "Publish"}
            </Button>
          </DialogFooter>
        </>
      );
  }
}

export function PublishDialog(props: Readonly<PublishDialogProps>) {
  const { isOpen, view, close } = props.publishing;
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{titleOf(view)}</DialogTitle>
          <DialogDescription aria-live="polite">
            {descriptionOf(view, props)}
          </DialogDescription>
        </DialogHeader>
        <PublishSteps {...props} />
      </DialogContent>
    </Dialog>
  );
}
