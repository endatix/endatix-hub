"use client";

import { PublicStatusPage } from "@/components/public-status/public-status-page";
import { useTrackEvent } from "@/features/analytics/posthog/client";
import {
  RichTextImageDisplay,
  useRespondentImagePass,
  useStorageWithSurvey,
} from "@/features/asset-storage/client";
import { useSurveyEmbedBehavior } from "@/features/embed-form";
import { DEFAULT_FILL_BACKGROUND_COLOR } from "@/features/embed-form/height-mode";
import { getEmbedMessagingContext } from "@/features/embed-form/ui/embed-messaging-context";
import type { EmbedFormInfo } from "@/features/embed-form/types";
import type { SubmissionOperation } from "@/features/public-form/application/submit-form-operation";
import { openedTarget } from "../application/submission-target";
import { recaptchaConfig } from "@/features/recaptcha/recaptcha-config";
import { SubmissionData } from "@/features/submissions/types";
import { ApiResult, Submission, type ApiError } from "@/lib/endatix-api";
import { useRichText } from "@/lib/survey-features/rich-text";
import {
  createScreenOutDecision,
  SCREEN_OUT_OUTCOME,
} from "@/lib/survey-features/screen-out";
import { useLoopAwareSummaryTable } from "@/lib/survey-features/summary-table";
import { useFormRuntime } from "@/lib/form-runtime/form-runtime.context";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useTransition,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  CompleteEvent,
  CurrentPageChangedEvent,
  DynamicPanelItemValueChangedEvent,
  MatrixCellValueChangedEvent,
  Model,
  SurveyModel,
  ValueChangedEvent,
} from "survey-core";
import "survey-core/survey-core.css";
import { Survey } from "survey-react-ui";
import { TriangleAlert } from "lucide-react";
import {
  useSubmissionQueue,
} from "../application/submission-queue";
import { useOpenedBinding } from "./use-opened-binding";
import { useBoundPrefill } from "../application/use-search-params-variables.hook";
import { LanguageSelector } from "./language-selector";
import { initializeRespondentLanguage } from "../application/use-language-selection.hook";
import styles from "./survey-component.module.css";
import { useSurveyModel } from "./use-survey-model.hook";
import { useSurveyTheme } from "./use-survey-theme.hook";
import { completePageTitle, respondentString } from "./respondent-strings";
import { useCompletePageCopy } from "./use-complete-page-copy";
import {
  saveCompletion,
  SUBMIT_FAILURE_MESSAGE,
  toFormErrorMessage,
} from "./save-completion";

/** Draws the test corner beside the survey; the completed and closed pages pass no model. */
export type RenderTestCorner = (model: SurveyModel | null) => ReactNode;

/** The test corner to draw, and the token saves go with instead of the form cookie's. */
export type TestSubmissionView = {
  renderCorner: RenderTestCorner;
  writeToken?: string;
};

interface SurveyComponentProps {
  partitionedCookie?:boolean;
  definition: string;
  definitionId: string;
  formId: string;
  submission?: Submission;
  theme?: string;
  customQuestions?: string[];
  requiresReCaptcha?: boolean;
  isEmbed?: boolean;
  /** What the page decided for a test submission; nothing for a real respondent. */
  testSubmission?: TestSubmissionView;
  embedForm?: EmbedFormInfo;
  onModelCreated?: (model: Model) => void;
  onSubmitSuccess?: (result: SubmissionOperation) => void;
}

type PartialUpdateEvent =
  | ValueChangedEvent
  | CurrentPageChangedEvent
  | DynamicPanelItemValueChangedEvent
  | MatrixCellValueChangedEvent;

export default function SurveyComponent({
  partitionedCookie,
  definition,
  definitionId,
  formId,
  submission,
  theme,
  customQuestions,
  requiresReCaptcha,
  isEmbed = false,
  testSubmission,
  embedForm,
  onModelCreated,
  onSubmitSuccess,
}: SurveyComponentProps) {
  const formRuntime = useFormRuntime();
  const { stateRef, updateState } = formRuntime;
  const runtimeToken = stateRef.current.token ?? testSubmission?.writeToken;

  const { error: surveyModelError, surveyModel } = useSurveyModel({
    formId,
    definition,
    submission,
    customQuestions,
    initializeLanguage: initializeRespondentLanguage,
    onModelCreated,
    formRuntime,
  });
  const target = {urlToken:runtimeToken,openedSubmissionId:stateRef.current.submissionId,partitionedCookie};
  const { enqueueSubmission, clearQueue, waitForInFlightPartial } = useSubmissionQueue(formId,target);
  const [, startSubmitting] = useTransition();
  const { theme: appliedTheme } = useSurveyTheme(theme, surveyModel);
  useRichText(surveyModel, { renderImage: useRespondentImagePass() });
  useLoopAwareSummaryTable(surveyModel);
  const { trackException } = useTrackEvent();
  const submissionUpdateGuard = useRef<boolean>(false);
  const completePageCopy = useCompletePageCopy();
  const shellRef = useRef<HTMLDivElement>(null);
  const decideScreenOutRef = useRef(createScreenOutDecision());

  const isFillMode = embedFillMode(isEmbed);

  const getSubmissionId = useCallback(() => {
    return stateRef.current.submissionId;
  }, [stateRef]);
  const handleSubmissionIdChange = useCallback(
    (id: string) => {
      updateState({ submissionId: id });
    },
    [updateState],
  );

  const { registerStorageHandlers, isStorageReady } = useStorageWithSurvey({
    model: surveyModel,
    formId,
    getSubmissionId,
    onSubmissionIdChange: handleSubmissionIdChange,
  });

  const isModelReady = surveyModel && isStorageReady;

  // Fill mode paints html/body directly: their backgrounds cover the full
  // iframe viewport regardless of their own box height (unlike a normal
  // element's), which is what reaches the space below the survey's own
  // (possibly shorter) content. Restoring the pre-fill-mode colors is a
  // separate effect, keyed only on isFillMode, so it fires on entering/
  // leaving fill mode — not on every re-paint from the effect below.
  useRestoreFillBackground(isFillMode);

  useEffect(() => {
    if (!isFillMode || !isModelReady || !surveyModel) {
      return;
    }

    // SurveyJS v3 paints the survey's surface color via its own injected
    // `:where(.sd-theme-root)` stylesheet onto `.sd-root-modern::before`,
    // not via a themeVariables custom property we can read and reapply —
    // guessing a --sjs*/--sjs2* variable name is what silently broke here
    // under v3 (h930). Ask the browser for the resolved color instead.
    // Until that's painted, use the same DEFAULT_FILL_BACKGROUND_COLOR the
    // CSS fallback already shows (survey-component.module.css), rather
    // than a second, version-sensitive guess.
    const paintFillBackground = () => {
      const card = shellRef.current?.querySelector(".sd-root-modern");
      const pseudoBackground = card
        ? getComputedStyle(card, "::before").backgroundColor
        : "";
      const isPainted =
        Boolean(pseudoBackground) &&
        pseudoBackground !== "transparent" &&
        pseudoBackground !== "rgba(0, 0, 0, 0)";
      const backgroundColor = isPainted
        ? pseudoBackground
        : DEFAULT_FILL_BACKGROUND_COLOR;

      document.documentElement.style.backgroundColor = backgroundColor;
      document.body.style.backgroundColor = backgroundColor;
    };

    // Paint immediately, and again on SurveyJS's own onAfterRenderSurvey:
    // by the time isModelReady flips, useSurveyTheme has already applied
    // in every case tried, but that ordering isn't a contract either side
    // promises — the second paint is the safety net for when it isn't,
    // and also covers a theme changing later via `appliedTheme` below.
    paintFillBackground();
    surveyModel.onAfterRenderSurvey.add(paintFillBackground);

    return () => {
      surveyModel.onAfterRenderSurvey.remove(paintFillBackground);
    };
  }, [isFillMode, isModelReady, surveyModel, appliedTheme]);

  const { sendEmbedMessage, registerEmbedHandlers } = useSurveyEmbedBehavior({
    isEmbed: isEmbed ?? false,
    formId,
    embedForm,
  });
  useEffect(() => {
    if (submission?.id) {
      updateState({ submissionId: submission.id });
    }
  }, [submission?.id, updateState]);

  const binding = useOpenedBinding({
    formId,
    definitionId,
    partitionedCookie,
    submission,
    urlToken: runtimeToken,
    isReady: Boolean(surveyModel),
  }, handleSubmissionIdChange);
  useBoundPrefill(binding === "bound" ? surveyModel : null,formId,{...target,frozenVariables:submission?.personalization?.variables});

  const surveyLocales = useMemo(() => surveyModel?.getUsedLocales() ?? [], [surveyModel]);

  const trackPartialChange = useCallback(
    (sender: SurveyModel, _event: PartialUpdateEvent) => {
      if (submissionUpdateGuard.current) {
        return;
      }

      enqueueSubmission(
        buildSubmissionData(sender, "partial", surveyLocales.length > 1),
      );
    },
    [enqueueSubmission, surveyLocales.length],
  );

  const submitForm = useCallback(
    (sender: SurveyModel, event: CompleteEvent) => {
      // The ref, not the transition's isSubmitting: a Try again right after a failure runs
      // before React commits isSubmitting=false, and must not be dropped.
      if (submissionUpdateGuard.current) {
        return;
      }

      // Set guard flag to prevent multiple submissions
      submissionUpdateGuard.current = true;

      clearQueue();
      // The complete page shows while the save runs; until the API saves, it must not say thank you.
      sender.showCompletePage = true;
      completePageCopy.showInterim(
        sender,
        completePageTitle(sender, "savingData"),
      );
      event.showSaveInProgress("Saving your answers...");
      const outcome: SaveOutcome = decideScreenOutRef.current(sender, event)
        ? SCREEN_OUT_OUTCOME
        : "complete";
      const submissionData = buildSubmissionData(
        sender,
        outcome,
        surveyLocales.length > 1,
      );

      const failSubmission = (error: ApiError["error"]) => {
        submissionUpdateGuard.current = false;

        // Keep showCompletePage true — SurveyJS renders showSaveError on the
        // complete page. Hiding it leaves a blank screen (surveyjs#4865).
        // Swap thank-you copy for a failure title; detail stays in the red banner.
        completePageCopy.showInterim(
          sender,
          completePageTitle(sender, "savingDataError"),
        );
        event.showSaveError(error.message ?? SUBMIT_FAILURE_MESSAGE);
        trackException("Form submission failed", {
          form_id: formId,
          error_message: error.message,
          error_details: error.details?.details ?? null,
        });
        sendEmbedMessage("form-error", toFormErrorMessage(error));
      };

      startSubmitting(async () => {
        const result = await saveCompletion({
          formId,
          submissionData,
          target: openedTarget(runtimeToken,stateRef.current.submissionId,partitionedCookie),
          needsReCaptcha:
            recaptchaConfig.isReCaptchaEnabled() && Boolean(requiresReCaptcha),
          securityCheckMessage: respondentString(
            sender,
            "hubSecurityCheckFailed",
          ),
          waitForInFlightPartial,
        });
        if (!ApiResult.isSuccess(result)) {
          failSubmission(result.error);
          return;
        }

        completePageCopy.restore(sender);
        updateState({ submissionId: result.data.submissionId });
        onSubmitSuccess?.(result.data);
        event.showSaveSuccess("The results were saved successfully!");
        sendEmbedMessage("form-complete", {
          submissionId: result.data.submissionId,
          success: true,
          isComplete: result.data.isComplete,
          status: result.data.status,
          completedAt: result.data.completedAt,
        });
      });
    },
    [
      formId,
      updateState,
      clearQueue,
      completePageCopy,
      waitForInFlightPartial,
      startSubmitting,
      trackException,
      requiresReCaptcha,
      sendEmbedMessage,
      onSubmitSuccess,
      surveyLocales.length,
      runtimeToken,
      stateRef,
      partitionedCookie,
    ],
  );

  useEffect(() => {
    if (!surveyModel || binding !== "bound") {
      return;
    }

    const unregisterStorage = registerStorageHandlers(surveyModel);
    const unregisterEmbed = registerEmbedHandlers(surveyModel);
    surveyModel.onComplete.add(submitForm);
    surveyModel.onValueChanged.add(trackPartialChange);
    surveyModel.onCurrentPageChanged.add(trackPartialChange);
    surveyModel.onDynamicPanelValueChanged.add(trackPartialChange);
    surveyModel.onMatrixCellValueChanged.add(trackPartialChange);

    return () => {
      unregisterStorage();
      unregisterEmbed();
      surveyModel.onComplete.remove(submitForm);
      surveyModel.onValueChanged.remove(trackPartialChange);
      surveyModel.onCurrentPageChanged.remove(trackPartialChange);
      surveyModel.onDynamicPanelValueChanged.remove(trackPartialChange);
      surveyModel.onMatrixCellValueChanged.remove(trackPartialChange);
    };
  }, [
    surveyModel,
    binding,
    submitForm,
    trackPartialChange,
    registerStorageHandlers,
    registerEmbedHandlers,
  ]);

  if (surveyModelError || binding === "failed") return <UnavailableSurvey isEmbed={isEmbed}/>;

  if (!isModelReady || binding !== "bound") {
    return <div>Loading...</div>;
  }

  const shellClassName = isEmbed
    ? `${styles.embedShell}${isFillMode ? ` ${styles.embedShellFill}` : ""}`
    : styles.layoutFullHeight;

  return (
    <div
      ref={shellRef}
      className={shellClassName}
      style={
        {
          ...surveyModel.themeVariables,
          ...(isFillMode
            ? { "--embed-fill-fallback-bg": DEFAULT_FILL_BACKGROUND_COLOR }
            : {}),
        } as CSSProperties
      }
    >
      {testSubmission?.renderCorner(surveyModel)}
      <LanguageSelector
        availableLocales={surveyLocales}
        surveyModel={surveyModel}
      />
      <RichTextImageDisplay preloadFrom={surveyModel}><Survey model={surveyModel} /></RichTextImageDisplay>
    </div>
  );
}

function UnavailableSurvey({isEmbed}:Readonly<{isEmbed:boolean}>) {
  return <PublicStatusPage icon={TriangleAlert} layout={isEmbed ? "embed" : "page"}
    message="Please try again later." title="Unable to load form" tone="warning"/>;
}

function embedFillMode(isEmbed:boolean) {
  const context = isEmbed ? getEmbedMessagingContext() : undefined;
  return context?.heightMode === "fill" && Boolean(context.embedId);
}

function useRestoreFillBackground(isFillMode:boolean) {
  useEffect(() => {
    if (!isFillMode) {
      return;
    }

    const previousHtmlBackground =
      document.documentElement.style.backgroundColor;
    const previousBodyBackground = document.body.style.backgroundColor;

    return () => {
      document.documentElement.style.backgroundColor = previousHtmlBackground;
      document.body.style.backgroundColor = previousBodyBackground;
    };
  }, [isFillMode]);

}

/** A partial save, a normal finish, or a screen-out (stored with `isComplete` false). */
type SaveOutcome = "partial" | "complete" | typeof SCREEN_OUT_OUTCOME;

function buildSubmissionData(
  sender: SurveyModel,
  outcome: SaveOutcome,
  includeLanguage: boolean,
): SubmissionData {
  const isScreenOut = outcome === SCREEN_OUT_OUTCOME;
  const submissionData: SubmissionData = {
    isComplete: outcome === "complete",
    jsonData: JSON.stringify(sender.data, null, 3),
    currentPage: sender.currentPageNo ?? 0,
    ...(isScreenOut && { collectionOutcome: SCREEN_OUT_OUTCOME }),
  };

  if (includeLanguage) {
    submissionData.metadata = JSON.stringify({ language: sender.locale });
  }

  return submissionData;
}

