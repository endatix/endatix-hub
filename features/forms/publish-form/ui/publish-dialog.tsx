"use client";

import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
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
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import {
  type FormPublication,
  LIVE_CHANGED_CODE,
} from "@/lib/endatix-api/forms/publication-types";
import type { QuestionLinks } from "@/lib/survey-features/survey-design/question-link";
import { reloadPage } from "@/lib/utils/reload-page";
import { CheckingAccess } from "../../ask-who-can-open/ui/access-unknown";
import { AfterPublishFallback } from "../../ask-who-can-open/ui/after-publish-fallback";
import {
  useAfterPublishChunk,
  type AfterPublishChunk,
} from "../../ask-who-can-open/use-after-publish-chunk";
import {
  useWhoCanOpen,
  type WhoCanOpenQuestion,
} from "../../ask-who-can-open/use-who-can-open";
import type { DesignerOwner } from "../../edit-draft/designer-access.server";
import {
  isOwnFirst,
  liveName,
  liveTitle,
  type PublishView,
} from "../publish-view";
import type { PublishForm } from "../use-publish-form";
import { ConfirmStep } from "./confirm-step";
import { onSingleClick } from "./on-single-click";
import { PublishFindings } from "./publish-findings";
import { PublishNote } from "./publish-note";
import { PublishReceipt } from "./publish-receipt";
import { useDisclosure, WhatChanged } from "./what-changed";

type PublishDialogProps = {
  /** The designer that publishes. Must be stable. */
  owner: DesignerOwner;
  formName: string;
  publishing: PublishForm;
  hasUnsavedChanges: boolean;
  isThemeUnsaved: boolean;
  /** The draft as last saved from, or loaded into, this designer. */
  savedDraft: FormDraft;
  /** The saved draft differs from the live form. */
  hasUnpublishedChanges: boolean;
  /** The links to the questions on the canvas now. */
  questionLinks: () => QuestionLinks;
};

const RETRY_LABEL: Partial<Record<PublishView["step"], string>> = {
  failed: "Try again",
  unconfirmed: "Try again",
};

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
    case "alreadyLive":
      return liveTitle(view);
    case "overtaken":
      return "Your draft is not published yet";
    case "unconfirmed":
      return "Publishing is not confirmed";
    case "failed":
      return "The form was not published";
  }
}

/** A change made to the live form outside the draft is a reason not to call that form unchanged. */
function reviewDescription({ findings }: PublishView & { step: "review" }) {
  return findings.some(({ code }) => code === LIVE_CHANGED_CODE)
    ? "Nothing was published."
    : "Nothing was published. The live form is unchanged.";
}

/** The author's changes that the live version does not have, or `otherwise`. */
function missingFromLive(
  { hasUnsavedChanges, hasUnpublishedChanges }: PublishDialogProps,
  otherwise: string,
) {
  if (hasUnsavedChanges)
    return "Respondents get this version. Your unsaved changes are not in it.";
  return hasUnpublishedChanges
    ? "Respondents get this version. The saved draft has newer changes that are not published."
    : otherwise;
}

const liveDescription = (run: FormPublication, props: PublishDialogProps) =>
  run.status === "failed"
    ? "Respondents get this version, but some work after publishing did not finish."
    : missingFromLive(props, "Respondents get this version.");

function confirmDescription({
  publishing,
  hasUnsavedChanges,
}: PublishDialogProps) {
  return `${publishing.isFirstPublish ? "This form is published for the first time. " : ""}${hasUnsavedChanges ? "Your unsaved changes are saved first. " : ""}Respondents then get this draft. Responses already started finish on the version they started on.`;
}

function overtakenDescription({
  run,
  isFollowed,
}: PublishView & { step: "overtaken" }) {
  if (!run.committedAt)
    return "Another publish of this form was running. It ended without publishing.";
  const what = `${liveName(run)} went live from another save of the draft`;
  return isFollowed ? `${what}.` : `${what} while you were publishing.`;
}

function descriptionOf(
  view: PublishView,
  props: PublishDialogProps,
): ReactNode {
  switch (view.step) {
    case "confirm":
      return confirmDescription(props);
    case "publishing":
      return "You can close this and keep working.";
    case "review":
      return reviewDescription(view);
    case "live":
      return liveDescription(view.run, props);
    case "alreadyLive":
      return missingFromLive(
        props,
        "Respondents already get this draft. There is nothing new to publish.",
      );
    case "overtaken":
      return overtakenDescription(view);
    case "unconfirmed":
    case "failed":
      return view.message;
  }
}

function Note({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
      {children}
    </p>
  );
}

function ThemeNote({ isUnsaved }: Readonly<{ isUnsaved: boolean }>) {
  return (
    <Note>
      {isUnsaved
        ? "Your theme change is not saved, and publishing does not include it. Select Save theme to make it live."
        : "The theme is not part of publishing: a theme change is live as soon as you save it."}
    </Note>
  );
}

function progressOf(status: FormPublication["status"] | undefined) {
  switch (status) {
    case undefined:
      return "Starting…";
    case "committing":
      return "Publishing…";
    case "published":
      return "Live. Finishing up…";
    default:
      return "Checking the draft…";
  }
}

/** Why a check says nothing about the newer changes, and how to include them. */
function OutdatedNote({ isUnsaved }: Readonly<{ isUnsaved: boolean }>) {
  return (
    <Note>
      {isUnsaved
        ? "Your unsaved changes are not part of this check. Check again to include them. You are asked before anything goes live."
        : "The draft has changed since this check. Check again to include the changes. You are asked before anything goes live."}
    </Note>
  );
}

/** The author has changes, unsaved or saved, that this publish did not include. */
function hasNewerEdits({
  publishing: { view },
  savedDraft,
  hasUnsavedChanges,
}: PublishDialogProps) {
  const published = "draft" in view ? view.draft : undefined;
  return (
    hasUnsavedChanges ||
    (published !== undefined && !sameObservation(published, savedDraft))
  );
}

/** The button that goes on from here: publish, try again, or reload a page that no longer can. */
function NextStep({
  publishing: { view, publish },
}: Readonly<Pick<PublishDialogProps, "publishing">>) {
  if ("isHubUpdated" in view && view.isHubUpdated)
    return <Button onClick={reloadPage}>Reload page</Button>;
  return (
    <Button key={view.step} onClick={onSingleClick(() => publish())}>
      {RETRY_LABEL[view.step] ?? "Publish"}
    </Button>
  );
}

/** What the author agrees to: the changes, a note about them, and what publishing leaves out. */
function Confirmation({
  owner,
  savedDraft,
  hasUnsavedChanges,
  isThemeUnsaved,
  publishing: { note, setNote, isFirstPublish },
}: Readonly<PublishDialogProps>) {
  const { version, baselineToken } = savedDraft;
  const disclosure = useDisclosure();
  return (
    <>
      {!isFirstPublish && (
        <WhatChanged
          key={`${version}:${baselineToken}`}
          owner={owner}
          draft={savedDraft}
          hasUnsavedChanges={hasUnsavedChanges}
          disclosure={disclosure}
        />
      )}
      <PublishNote note={note} onChange={setNote} />
      <ThemeNote isUnsaved={isThemeUnsaved} />
    </>
  );
}

type StepProps = PublishDialogProps & {
  onGoTo: (go: () => void) => void;
  question: WhoCanOpenQuestion;
  /** What follows the receipt: `undefined` while it loads, `null` when it could not. */
  chunk: AfterPublishChunk | null | undefined;
  titleId: string;
};

/** The receipt of the author's own publish, then who can open the form that is live. */
function LiveStep({
  owner,
  publishing: { close },
  question,
  chunk,
  titleId,
  view,
}: Readonly<
  StepProps & { view: PublishView & { step: "live" | "alreadyLive" } }
>) {
  const following = {
    formId: owner.formId,
    isFirst: isOwnFirst(view),
    question,
    onNavigate: close,
  };
  return (
    <>
      <div className="-mx-6 flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-1">
        {view.step === "live" && <PublishReceipt view={view} />}
        {chunk && <chunk.AfterPublish {...following} labelledBy={titleId} />}
        {chunk === null && <AfterPublishFallback {...following} />}
        {chunk === undefined && <CheckingAccess />}
      </div>
      <DialogFooter>
        {chunk && question.isAsking ? (
          <chunk.AccessAnswerButtons question={question} />
        ) : (
          <Button key="done" onClick={onSingleClick(close)}>
            Done
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

function PublishSteps(props: Readonly<StepProps>) {
  const { publishing, hasUnsavedChanges, questionLinks, onGoTo } = props;
  const { view, close, publish, publishAnyway } = publishing;
  const isOutdated = hasNewerEdits(props);
  switch (view.step) {
    case "review":
      return (
        <>
          {isOutdated && <OutdatedNote isUnsaved={hasUnsavedChanges} />}
          <PublishFindings
            findings={view.findings}
            isOutdated={isOutdated || !!view.isFollowed}
            questionLinks={questionLinks}
            onGoTo={onGoTo}
            onCancel={close}
            onCheckAgain={() => publish()}
            onPublishAnyway={(accepted) =>
              void publishAnyway(view.draft, accepted)
            }
          />
        </>
      );
    case "publishing":
      return (
        <DialogFooter className="items-center">
          <Spinner size={20} />
          <output className="text-sm sm:mr-auto">
            {progressOf(view.status)}
          </output>
          <Button variant="outline" onClick={onSingleClick(close)}>
            Close
          </Button>
        </DialogFooter>
      );
    case "live":
    case "alreadyLive":
      return <LiveStep {...props} view={view} />;
    case "confirm":
      return (
        <ConfirmStep {...props}>
          <Confirmation {...props} />
        </ConfirmStep>
      );
    default:
      return (
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <NextStep publishing={publishing} />
        </DialogFooter>
      );
  }
}

type StepTitleProps = PublishForm & {
  id: string;
  title: RefObject<HTMLHeadingElement | null>;
  question: WhoCanOpenQuestion;
};

/** It takes the focus from the buttons an answer about the form's access replaces. */
function useFocusOnAnswer(
  title: StepTitleProps["title"],
  { isAsking, isSaving }: WhoCanOpenQuestion,
) {
  const shown = useRef({ isAsking, isSaving });
  useEffect(() => {
    const isEnded =
      (shown.current.isAsking && !isAsking) ||
      (shown.current.isSaving && !isSaving);
    if (isEnded) title.current?.focus();
    shown.current = { isAsking, isSaving };
  }, [isAsking, isSaving, title]);
}

/** It takes the focus when a result turns into the question, so no key pressed for the result answers it. */
function StepTitle({
  id,
  isOpen,
  view,
  title,
  question,
}: Readonly<StepTitleProps>) {
  useFocusOnAnswer(title, question);
  const shown = useRef<PublishView["step"]>(undefined);
  useEffect(() => {
    if (isOpen && view.step === "confirm" && shown.current)
      title.current?.focus();
    shown.current = isOpen ? view.step : undefined;
  }, [isOpen, view.step, title]);
  return (
    <DialogTitle id={id} ref={title} tabIndex={-1} className="outline-none">
      {titleOf(view)}
      {question.isAsking && ". Who can open it?"}
    </DialogTitle>
  );
}

/** What the dialog shows; closing it ends the question about access. */
function PublishDialogBody({
  title,
  ...props
}: Readonly<
  Omit<StepProps, "question" | "chunk" | "titleId"> &
    Pick<StepTitleProps, "title">
>) {
  const { view } = props.publishing;
  const titleId = useId();
  const isLive = view.step === "live" || view.step === "alreadyLive";
  const chunk = useAfterPublishChunk(view.step === "publishing" || isLive);
  const question = useWhoCanOpen({
    owner: props.owner,
    formName: props.formName,
    isLive,
    isFirst: isOwnFirst(view),
    canAsk: !!chunk,
    isShown: props.publishing.isShown,
    access: props.publishing.access,
  });
  return (
    <>
      <DialogHeader aria-live="polite">
        <StepTitle
          {...props.publishing}
          id={titleId}
          title={title}
          question={question}
        />
        <DialogDescription>{descriptionOf(view, props)}</DialogDescription>
      </DialogHeader>
      <PublishSteps
        {...props}
        question={question}
        chunk={chunk}
        titleId={titleId}
      />
    </>
  );
}

export function PublishDialog(props: Readonly<PublishDialogProps>) {
  const { isOpen, view, close } = props.publishing;
  const title = useRef<HTMLHeadingElement>(null);
  const goTo = useRef<() => void>(undefined);
  /** The dialog keeps the focus until it has closed, so the canvas gets it only then. */
  const closeAndGoTo = (go: () => void) => {
    goTo.current = go;
    close();
  };
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] flex-col sm:has-[[data-changes][data-state=open]]:max-w-3xl sm:has-[[data-share]]:max-w-2xl"
        onOpenAutoFocus={(event) => {
          // Not on a button: the Enter that opened this may still be held.
          event.preventDefault();
          title.current?.focus();
        }}
        onPointerDownOutside={(event) => {
          // The dialog shrinks as publishing starts, so a double click on Publish ends outside it.
          if (view.step === "publishing") event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          if (!goTo.current) return;
          event.preventDefault();
          goTo.current();
          goTo.current = undefined;
        }}
      >
        <PublishDialogBody {...props} title={title} onGoTo={closeAndGoTo} />
      </DialogContent>
    </Dialog>
  );
}
