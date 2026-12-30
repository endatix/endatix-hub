"use client";

import type { ShowText } from "../../edit-draft/text-keeper";
import { useFormEditorHeader } from "../editor/use-form-editor-header.hook";
import FormEditorHeader from "../editor/form-editor-header";
import FormEditorContainer from "../editor/form-editor-container";
import type { FormEditorWithChatProps } from "../editor/form-editor-with-chat";
import {
  DesignSurveyProvider,
  useSurveyDesigner,
} from "@/lib/survey-features/designer/design-survey.context";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { ICreatorOptions } from "survey-creator-core";
import type { Route } from "next";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  useState,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type RefObject,
} from "react";
import { useFormAssistant } from "@/features/forms/use-cases/design-form/form-assistant.context";
import { toast } from "@/components/ui/toast";
import { Result } from "@/lib/result";
import { togglePreview } from "@/lib/survey-features/survey-design/ui";
import { parseSurveyJson } from "@/lib/survey-js";
import type { FormDesignReturn } from "../../form-workspace";
import { DiscardDialog } from "../../discard-draft/ui/discard-dialog";
import { discardBlockedBy } from "../../discard-draft/discard-blocked-by";
import {
  useDiscardDraft,
  type DiscardDraft,
} from "../../discard-draft/use-discard-draft";
import { DraftConflictDialog } from "../../edit-draft/draft-conflict-dialog";
import { DesignerSaveStatus } from "./designer-save-status";
import { PublishMenu } from "./publish-menu";
import { RecoveryNotices } from "../../edit-draft/set-aside-notice";
import {
  useFormDraft,
  type OpenFormDraft,
} from "../../edit-draft/use-form-draft";
import { useLeaveDesigner } from "../../edit-draft/use-leave-designer";
import { PublishButton } from "../../publish-form/ui/publish-button";
import { PublishDialog } from "../../publish-form/ui/publish-dialog";
import {
  usePublishForm,
  type PublishForm,
} from "../../publish-form/use-publish-form";
import type { DesignerAudience, FormEditorHandle } from "../editor/form-editor";
import { PreviewButton } from "../editor/preview-button";
import { CopyFormLinkButton } from "../../share-form/ui/copy-form-link-button";
import type { FormAccessSource } from "../../ask-who-can-open/use-form-access";
import { SaveThemeButton } from "../editor/save-theme-button";
import { AssistantVersionDialog } from "./assistant-version-dialog";
import { useAssistantVersion } from "./use-assistant-version";

export interface FormDesignerWrapperProps {
  formId: string;
  /** Whose designer this is (`editorScope`): a save by another account is refused. */
  scope: string;
  /** The form's draft when the page was opened. A page refresh does not replace the open canvas. */
  draft: FormDraft;
  canEdit: boolean;
  canPublish: boolean;
  /** Whether this device may keep a copy of the edits: not of a support session's. */
  mayKeepCopies: boolean;
  formName: string;
  options?: ICreatorOptions;
  themeId?: string;
  isPublic?: boolean;
  formIsEnabled?: boolean;
  /** The author chose who can respond in the Publish dialog. Must be stable. */
  onAccess?: (isPublic: boolean) => void;
  /** Nobody had published the form when the page was opened. */
  awaitsFirstPublish?: boolean;
  /** The workspace page the designer was opened from; Back returns there. */
  designReturn?: FormDesignReturn;
  audience?: DesignerAudience | null;
  /** The ID that a draft names this person by. */
  myUserId?: string;
  /** Whether the author publishes now: closing the designer then would hide how that ends. */
  publishingRef?: RefObject<boolean | null>;
}

type OpenDraftOptions = Pick<
  FormDesignerWrapperProps,
  "formId" | "scope" | "canEdit" | "formName" | "mayKeepCopies"
> & { opened: FormDraft; isDialogOpen: RefObject<boolean> };

const FINISHING = "Your last save has not finished yet. Try again in a moment.";
const NOT_APPLIED =
  "The assistant's version was not applied. Choose which draft to keep, then ask again.";

/** Whether something on screen is not saved. Without the permission to edit, nothing ever is. */
function hasUnsavedWork(
  { view, isPaused, blockedBy, isTyping }: OpenFormDraft,
  isJsonModified: boolean,
) {
  return isJsonModified || isTyping || !!view?.count || isPaused || !!blockedBy;
}

/** The open draft with the editor it is on: what is unsaved, and what the assistant may replace. */
function useOpenDraft(options: OpenDraftOptions) {
  const { canEdit } = options;
  const { isJsonModified, setHasUnsavedChanges } = useSurveyDesigner();
  const editor = useRef<FormEditorHandle | null>(null);
  const draft = useFormDraft(options);
  const { controller, latest, isFinishing } = draft;
  const { flush, load, conflict, restored } = draft;

  const onEditorReady = useCallback((ready: FormEditorHandle) => {
    editor.current = ready;
  }, []);
  const questionLinks = useCallback(
    () => editor.current?.questionLinks() ?? (() => undefined),
    [],
  );
  const saveTheme = useCallback(async () => editor.current?.saveTheme(), []);
  const openText = useCallback(
    (...args: Parameters<ShowText>) =>
      editor.current?.openText(...args) ?? false,
    [],
  );
  const openOrClosePreview = useCallback(
    () => togglePreview(editor.current?.getCreator() ?? null),
    [],
  );
  /** Queues what the JSON tab holds; the reason when it cannot. */
  const commitText = useCallback(() => {
    const text = editor.current?.commitText();
    return text && Result.isError(text) ? text.message : undefined;
  }, []);
  /** Saves every edit now; the reason when some of it is not saved. */
  const settle = useCallback(
    async (options?: { hold: boolean }) => commitText() ?? flush(options),
    [commitText, flush],
  );
  const hold = useCallback(() => controller?.hold(), [controller]);
  const release = useCallback(() => controller?.release(), [controller]);
  const saveToPublish = useCallback(async () => {
    const problem = isFinishing ? FINISHING : await settle({ hold: true });
    if (!problem) {
      // Undo would take back what is being published.
      restored?.dismiss();
      return true;
    }
    if (controller?.editingPaused) conflict.review();
    else toast.error(problem);
    return false;
  }, [isFinishing, settle, controller, conflict, restored]);

  const isUnsaved = canEdit && hasUnsavedWork(draft, isJsonModified);
  useEffect(
    () => setHasUnsavedChanges(isUnsaved),
    [isUnsaved, setHasUnsavedChanges],
  );

  const readSurvey = useCallback((): Result<object> => {
    if (isFinishing) return Result.error(FINISHING);
    return (
      editor.current?.survey() ??
      Result.success(parseSurveyJson(latest.current.jsonData) ?? {})
    );
  }, [isFinishing, latest]);
  const loadAnswer = useCallback(
    (survey: object) => {
      if (!load(survey)) toast.error(NOT_APPLIED);
    },
    [load],
  );
  const assistant = useAssistantVersion({
    readSurvey,
    onUse: loadAnswer,
    isDialogOpen: options.isDialogOpen,
  });

  return {
    ...draft,
    onEditorReady,
    questionLinks,
    saveTheme,
    openText,
    openOrClosePreview,
    commitText,
    settle,
    saveToPublish,
    hold,
    release,
    isUnsaved,
    assistant,
  };
}

/** A first publish needs no change: the form goes live as it is. */
const isPublishable = (
  { hasUnpublishedChanges }: FormDraft,
  { isFirstPublish }: PublishForm,
) => hasUnpublishedChanges || isFirstPublish;

/** Why the author cannot publish now; `undefined` when they can. */
function publishBlockedBy(state: {
  canPublish: boolean;
  hasJsonErrors: boolean;
  hasChanges: boolean;
}) {
  if (!state.canPublish)
    return "You don't have permission to publish this form.";
  if (state.hasJsonErrors) return "Fix the errors in the JSON editor first.";
  if (!state.hasChanges) return "The live form already matches this draft.";
  return undefined;
}

/** Whether the author has another question to answer first. A conflict closes the dialog that is open. */
const isAskingOther = (
  { isOpen }: PublishForm,
  { view }: DiscardDraft,
  { isPaused }: OpenFormDraft,
) => isOpen || view.step !== "closed" || isPaused;

/** The page Back returns to. */
function backTo(designReturn: FormDesignReturn | undefined, formId: string) {
  return (
    designReturn ?? { href: `/forms/${formId}` as Route, label: "Overview" }
  );
}

/**
 * Only for authors with the assistant. It loads as the designer opens, whole: a part that loads on a
 * later click is gone after a Hub update, and the failed load would take unsaved edits with it.
 */
const FormEditorWithChat = dynamic(
  () => import("../editor/form-editor-with-chat"),
);

type DesignerEditorProps = Omit<
  FormEditorWithChatProps,
  "onAssistantAnswer" | "readDefinition"
> & { canEdit: boolean; assistant: ReturnType<typeof useAssistantVersion> };

/** The editor, beside the assistant for an author who may use it. */
function DesignerEditor({
  canEdit,
  assistant,
  ...editor
}: Readonly<DesignerEditorProps>) {
  const { isAssistantEnabled } = useFormAssistant();
  if (!isAssistantEnabled || !canEdit)
    return <FormEditorContainer {...editor} readOnly={!canEdit} />;
  return (
    <FormEditorWithChat
      {...editor}
      onAssistantAnswer={assistant.onAnswer}
      readDefinition={assistant.readDefinition}
    />
  );
}

/** Tells the owner of the ref whether a publication is open, starting or running. */
function usePublishingRef(
  ref: RefObject<boolean | null> | undefined,
  { isOpen, isStarting, view }: ReturnType<typeof usePublishForm>,
) {
  useImperativeHandle(
    ref,
    () => isOpen || isStarting || view.step === "publishing",
  );
}

/** Read at each copy: the page does not read the form again, and a colleague can change its access meanwhile. */
const latestAccess = (source: FormAccessSource) => () =>
  source.read().then((known) => known?.access ?? null);

function FormDesignerContent({
  formId,
  scope,
  draft: opened,
  canEdit,
  canPublish,
  mayKeepCopies,
  formName,
  themeId,
  isPublic,
  onAccess,
  awaitsFirstPublish = false,
  designReturn,
  myUserId,
  publishingRef,
  ...editorProps
}: Readonly<FormDesignerWrapperProps>) {
  const router = useRouter();
  const { hasJsonErrors } = useSurveyDesigner();
  const [isThemeUnsaved, setIsThemeUnsaved] = useState(false);
  /** Chosen in the Publish dialog; the page does not read the form again. */
  const [chosenPublic, setChosenPublic] = useState<boolean>();
  // Stable: a new one would read who can open the form again on every render.
  const chooseAccess = useCallback(
    (chosen: boolean) => {
      setChosenPublic(chosen);
      onAccess?.(chosen);
    },
    [onAccess],
  );
  const isPublishOpen = useRef(false);
  const isDiscardOpen = useRef(false);
  const isViewOpen = useRef(false);
  const isDialogOpen = useMemo(
    () => ({
      get current() {
        return (
          isPublishOpen.current || isDiscardOpen.current || isViewOpen.current
        );
      },
    }),
    [],
  );
  const draft = useOpenDraft({
    formId,
    scope,
    opened,
    canEdit,
    formName,
    mayKeepCopies,
    isDialogOpen,
  });
  const { isUnsaved, settle, commitText, controller, isBlocked } = draft;
  const { hasUnpublishedChanges } = draft.head;

  const hasThemeEdits = useRef(false);
  const onThemeChange = useCallback((isUnsaved: boolean) => {
    hasThemeEdits.current = isUnsaved;
    setIsThemeUnsaved(isUnsaved);
  }, []);
  const back = backTo(designReturn, formId);
  const headerState = useFormEditorHeader({
    formId,
    initialFormName: formName,
    canEdit,
  });
  const publishing = usePublishForm({
    owner: draft.owner,
    latest: draft.latest,
    save: draft.saveToPublish,
    hold: draft.hold,
    release: draft.release,
    isUnsaved,
    awaitsFirstPublish,
    opened,
    head: draft.head,
    isShown: isPublishOpen,
    isPaused: draft.isPaused,
    onStale: draft.onStale,
    onEnded: draft.refresh,
    readAgain: draft.refresh,
    onHubUpdated: draft.onHubUpdated,
    onAccess: chooseAccess,
  });
  const discarding = useDiscardDraft({ ...draft, isShown: isDiscardOpen });
  const draftMenu = useRef<HTMLButtonElement>(null);
  const [isViewing, setIsViewing] = useState(false);
  // A draft that changed elsewhere has its own dialog, and these changes are no longer the draft's.
  if (isViewing && draft.isPaused) setIsViewing(false);
  useEffect(() => {
    isViewOpen.current = isViewing;
  }, [isViewing]);
  const { isStarting, isUnanswered, whenAnswered } = publishing;
  const settleAll = useCallback(async () => {
    await whenAnswered();
    const problem = await settle();
    // What the author did while the last edit was sent also counts.
    const isLeft =
      !!(problem ?? commitText()) || isBlocked() || hasThemeEdits.current;
    return !isLeft && !controller?.hasLocalWork && !isUnanswered();
  }, [whenAnswered, isUnanswered, settle, commitText, isBlocked, controller]);
  const risk = useCallback(() => {
    const isStarting = isUnanswered();
    const isLeft =
      !!commitText() ||
      isBlocked() ||
      hasThemeEdits.current ||
      !!controller?.hasLocalWork;
    return { isStarting, isUnsaved: isLeft || !isStarting };
  }, [isUnanswered, commitText, isBlocked, controller]);
  const { isLeaving, leave, settleToReload } = useLeaveDesigner({
    isUnsaved: isUnsaved || isThemeUnsaved,
    isStarting,
    settle: settleAll,
    risk,
  });
  usePublishingRef(publishingRef, publishing);
  const { onDialogClosed } = draft.assistant;
  const canAnswer = !isViewing && !isAskingOther(publishing, discarding, draft);
  useEffect(() => {
    if (canAnswer) onDialogClosed();
  }, [canAnswer, onDialogClosed]);

  const isPublishing = publishing.view.step === "publishing";
  const shared = {
    ...editorProps,
    formId,
    formName,
    themeId,
    isPublic: chosenPublic ?? isPublic,
    loaded: draft.loaded,
    autosave: canEdit ? draft : undefined,
    isPaused: draft.isInert,
    onEditorReady: draft.onEditorReady,
    onThemeModificationChange: onThemeChange,
  };

  const statusFacts = {
    owner: draft.owner,
    head: draft.head,
    isUnsaved,
    isNeverPublished: publishing.isFirstPublish,
    canPublish,
  };

  return (
    // Isolated, so the Creator's own layers stay below the dialogs.
    <div className="isolate flex h-full flex-col">
      <FormEditorHeader
        {...headerState}
        isPublic={shared.isPublic}
        canEdit={canEdit}
        backLabel={`Back to ${back.label}`}
        onBack={() => void leave(() => router.push(back.href))}
        isLeaving={isLeaving}
        saveStatus={
          <DesignerSaveStatus
            draft={draft}
            commitText={draft.commitText}
            canEdit={canEdit}
            facts={statusFacts}
          />
        }
        themeAction={
          canEdit &&
          isThemeUnsaved && <SaveThemeButton onSave={draft.saveTheme} />
        }
        publishAction={
          <>
            <CopyFormLinkButton
              formId={formId}
              access={latestAccess(publishing.access)}
            />
            <PreviewButton onToggle={draft.openOrClosePreview} />
            <PublishMenu
              isViewing={isViewing}
              onViewingChange={setIsViewing}
              publishButton={
                <PublishButton
                  blockedBy={publishBlockedBy({
                    canPublish,
                    hasJsonErrors: canEdit && hasJsonErrors,
                    hasChanges:
                      isPublishable(draft.head, publishing) || isUnsaved,
                  })}
                  isPublishing={isPublishing}
                  onClick={publishing.open}
                />
              }
              canAct={!!controller}
              owner={draft.owner}
              head={draft.head}
              isPublishing={isPublishing || isStarting}
              trigger={draftMenu}
              blockedBy={(isBusy) =>
                discardBlockedBy({
                  head: draft.head,
                  isNeverPublished: publishing.isFirstPublish,
                  isOnline: navigator.onLine,
                  isUnsaved: isUnsaved || !controller?.isSaved,
                  isPublishing: isBusy,
                })
              }
              onDiscard={() => void discarding.open()}
            />
          </>
        }
      />
      <RecoveryNotices
        draft={draft}
        save={settleToReload}
        openText={draft.openText}
      />
      <PublishDialog
        owner={draft.owner}
        formName={headerState.name}
        questionLinks={draft.questionLinks}
        publishing={publishing}
        hasUnsavedChanges={isUnsaved}
        isThemeUnsaved={isThemeUnsaved}
        savedDraft={draft.head}
        hasUnpublishedChanges={hasUnpublishedChanges}
      />
      <DiscardDialog discarding={discarding} trigger={draftMenu} />
      <DraftConflictDialog conflict={draft.conflict} myUserId={myUserId} />
      <AssistantVersionDialog {...draft.assistant.dialog} />
      <DesignerEditor
        {...shared}
        canEdit={canEdit}
        assistant={draft.assistant}
      />
    </div>
  );
}

export default function FormDesignerWrapper(
  props: Readonly<FormDesignerWrapperProps>,
) {
  return (
    <DesignSurveyProvider>
      <FormDesignerContent {...props} />
    </DesignSurveyProvider>
  );
}
