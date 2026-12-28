import { useState, useEffect, useRef } from "react";
import { TelemetryLogger } from "@/features/telemetry";
import type { Model } from "survey-core";
import { createLocalizedModel } from "@/lib/localization/create-localized-model";
import { Submission } from "@/lib/endatix-api";
import { initializeCustomQuestions } from "@/lib/questions";
import { registerAudioQuestion } from "@/lib/questions/audio-recorder";
import addRandomizeGroupFeature from "@/lib/questions/features/group-randomization";
import { applyPersonalizationToModel } from "@/lib/personalization/apply-personalization";
import { applyVariablesToModel } from "../application/use-dynamic-variables.hook";
import type { SubmissionData } from "@/features/submissions/types";
import { questionLoaderModule } from "@/lib/questions/question-loader-module";
import { customQuestions as customQuestionsList } from "@/customizations/questions/question-registry";
import {
  applyAnswers,
  applyMissingVariables,
  dropMisfits,
  forgetAnswers,
  readAnswers,
  variablesOf,
  type CarriedResponse,
} from "../application/carried-answers";
import type { ResponsePage } from "../application/response-end";
import { useSubmissionQueue } from "../application/submission-queue";
import { useSearchParamsVariables } from "../application/use-search-params-variables.hook";
import { setSubmissionData } from "@/lib/survey-features";
import { useInitOnly } from "@/lib/utils/hooks";
import { useQuestionLoops } from "@/lib/survey-features/question-loops";
import { useAnyAnswered } from "@/lib/survey-features/any-answered";
import { FormRuntimeContextValue } from "@/lib/form-runtime/form-runtime.context";

interface UseSurveyModelProps {
  formId: string;
  definition: string;
  submission?: Submission;
  customQuestions?: string[];
  initializeLanguage?: (model: Model) => void;
  onModelCreated?: (model: Model) => void;
  formRuntime?: FormRuntimeContextValue;
  /** The link's token, for the query-string save. */
  urlToken?: string;
  page?: ResponsePage;
}

/** The new response could not be opened, so the kept answers still wait in the tab. */
export type NotOpened = { model: Model; kept: CarriedResponse };

/** survey-core's default `--sd-mobile-width`: a survey narrower than this uses its mobile layout. */
const SURVEY_MOBILE_WIDTH = 600;

/**
 * Starts the survey in the layout its width calls for. survey-core measures its root only after
 * the first paint, so a phone otherwise sees the desktop layout (multi-column choices) for a frame,
 * then the whole page shifts. The public form fills the viewport, and survey-core's own measure
 * still corrects any difference.
 */
function startInViewportLayout(model: Model): Model {
  model.setIsMobile(window.innerWidth < SURVEY_MOBILE_WIDTH);
  return model;
}

export function useSurveyModel({
  formId,
  definition,
  customQuestions,
  initializeLanguage,
  submission,
  onModelCreated,
  formRuntime,
  urlToken,
  page,
}: UseSurveyModelProps) {
  const [error, setError] = useState<string | null>(null);
  const [surveyModel, setSurveyModel] = useState<Model | null>(null);
  const [notOpened, setNotOpened] = useState<NotOpened>();
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(true);
  const { processSearchParams, cleanupUrl } = useSearchParamsVariables(formId, {
    urlToken,
    page,
  });
  const { enqueueSubmission } = useSubmissionQueue(formId, urlToken, page);
  const { initGlobals: initAnyAnsweredGlobals } = useAnyAnswered();
  const {
    initGlobals: initQuestionLoopsGlobals,
    bindToSurvey: bindQuestionLoops,
  } = useQuestionLoops();
  const isInitializedRef = useRef(false);
  const identityRef = useRef<string | null>(null);
  const submissionRef = useInitOnly(submission);
  // One result for every run of the effect: a render during the open starts another run.
  const keptRef = useRef<ReturnType<typeof openForKept>>(undefined);

  useEffect(() => {
    const loadCustomQuestions = async () => {
      try {
        // Load built-in custom questions
        if (customQuestions?.length) {
          initializeCustomQuestions(customQuestions);
        }
        // Load dynamic questions from form metadata
        for (const questionName of customQuestionsList) {
          try {
            await questionLoaderModule.loadQuestion(questionName);
            console.debug(`✅ Loaded custom question: ${questionName}`);
          } catch (error) {
            console.warn(
              `⚠️ Failed to load custom question: ${questionName}`,
              error,
            );
          }
        }
      } catch (error) {
        console.error("Error loading questions:", error);
      } finally {
        setIsLoadingQuestions(false);
      }
    };

    void loadCustomQuestions();
  }, [customQuestions]);

  useEffect(() => {
    const identity = `${formId}:${definition}`;
    if (identityRef.current !== identity) {
      identityRef.current = identity;
      isInitializedRef.current = false;
      setNotOpened(undefined);
      keptRef.current = undefined;
    }

    const shouldSkipInitialization =
      !definition || isLoadingQuestions || isInitializedRef.current;

    if (shouldSkipInitialization) {
      return;
    }

    initPublicSurveyRuntime();
    initAnyAnsweredGlobals();
    initQuestionLoopsGlobals();
    let active = true;
    let unbindQuestionLoops: (() => void) | undefined;
    void createLocalizedModel(definition).then(startInViewportLayout)
      .then(async (model) => {
        if (!active) return;
        const initialSubmission = submissionRef.current;
        const person = formRuntime?.stateRef.current.respondentKey;
        const isNew = !initialSubmission && !urlToken;
        keptRef.current ??= openForKept(
          formId,
          person,
          isNew ? page : undefined,
        );
        const { carried, unopened, isReloading } = await keptRef.current;
        if (!active || isReloading) return;
        if (unopened) {
          initializeLanguage?.(model);
          setNotOpened({ model, kept: unopened });
          isInitializedRef.current = true;
          return;
        }
        restoreSubmission(model, initialSubmission, setError);
        if (carried) applyAnswers(model, carried.answers);
        initializeLanguage?.(model);
        onModelCreated?.(model);
        processSearchParams(model);
        applyPersonalizationToModel(model, initialSubmission?.personalization);
        // Again: a choice taken from another question was dropped while no variable showed it.
        if (carried) {
          applyMissingVariables(model, carried.variables);
          applyAnswers(model, carried.answers);
        }
        // Last: a loop has no entry for an item that only a variable shows, and would drop its answers.
        unbindQuestionLoops = bindQuestionLoops(model);
        // Filling in the answers saves nothing, and this tab no longer keeps them.
        const save = carried && saveOfCarried(model, carried);
        if (save) enqueueSubmission(save);
        setSurveyModel(model);
        isInitializedRef.current = true;
        cleanupUrl();
        formRuntime?.updateState({ surveyModel: model });
      })
      .catch((cause: unknown) => {
        if (active) setError(reportInitializationFailure(cause));
      });

    return () => {
      active = false;
      unbindQuestionLoops?.();
    };
  }, [
    formId,
    definition,
    isLoadingQuestions,
    processSearchParams,
    cleanupUrl,
    submissionRef,
    onModelCreated,
    initializeLanguage,
    initAnyAnsweredGlobals,
    initQuestionLoopsGlobals,
    bindQuestionLoops,
    formRuntime,
    enqueueSubmission,
    urlToken,
    page,
  ]);

  return {
    error,
    surveyModel,
    notOpened,
  };
}

let isPublicSurveyRuntimeInitialized = false;

function reportInitializationFailure(cause: unknown) {
  const message = "Failed to initialize survey";
  // Parser messages and custom question exceptions can contain form data.
  let failureKind = "unknown";
  if (cause instanceof SyntaxError) failureKind = "syntax";
  else if (cause instanceof TypeError) failureKind = "type";
  else if (cause instanceof Error) failureKind = "runtime";
  TelemetryLogger.error(message, undefined, { failureKind });
  return message;
}

function restoreSubmission(
  model: Model,
  submission: Submission | undefined,
  onError: (message: string) => void,
) {
  if (!submission) return;
  setSubmissionData(model, submission.jsonData, onError);
  model.currentPageNo = submission.currentPage ?? 0;
  applyVariablesToModel(model, submission.metadata);
}

type KeptOpen = {
  /** The answers to fill in. */
  carried?: CarriedResponse;
  /** The answers that no response could be opened for. */
  unopened?: CarriedResponse;
  isReloading?: boolean;
};

/** Opens the response that kept answers are for: they may not fill in one the browser already holds. */
async function openForKept(
  formId: string,
  person: string | undefined,
  page: ResponsePage | undefined,
): Promise<KeptOpen> {
  const kept = readAnswers(formId, person);
  if (!kept) return {};

  const opened = await page?.openFirst?.();
  if (opened === "failed") return { unopened: kept };

  // Used now or never: answers left behind would fill in a later response.
  forgetAnswers(formId);
  return {
    carried: opened === "new" ? kept : undefined,
    isReloading: opened === "reloading",
  };
}

/** Drops the answers that don't fit, and returns the save of what is left. */
function saveOfCarried(
  model: Model,
  { answers, variables }: CarriedResponse,
): SubmissionData | undefined {
  const hasAnswers = dropMisfits(model, answers);
  const hasVariables = Object.keys(variables).length > 0;
  if (!hasAnswers && !hasVariables) return undefined;

  const jsonData = JSON.stringify(model.data);
  const language = model.locale;
  const metadata = JSON.stringify({ variables: variablesOf(model), language });
  return {
    ...(hasAnswers && { isComplete: false, jsonData }),
    ...(hasVariables && { metadata }),
  };
}

function initPublicSurveyRuntime(): void {
  if (isPublicSurveyRuntimeInitialized) {
    return;
  }

  registerAudioQuestion();
  addRandomizeGroupFeature();
  isPublicSurveyRuntimeInitialized = true;
}
