"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { TriangleAlert } from "lucide-react";
import type { SurveyCreatorModel } from "survey-creator-core";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { SpecializedSurveyQuestionType } from "@/lib/questions/infrastructure/specialized-survey-question";
import {
  definitionSource,
  subscribeDefinitionSources,
} from "@/lib/survey-features/survey-design/definition-source";
import { useRetryCustomQuestions } from "./use-retry-custom-questions";

const NONE: readonly string[] = [];

/** The types the canvas left out; it can only be looked at while there are any. */
function useViewOnlyWhileTypesAreMissing(
  creator: SurveyCreatorModel | null,
  readOnly: boolean,
) {
  const missing = useSyncExternalStore(
    subscribeDefinitionSources,
    () => definitionSource(creator)?.missingTypes ?? NONE,
    () => NONE,
  );
  const isViewOnly = readOnly || missing.length > 0;
  useEffect(() => {
    if (creator && creator.readOnly !== isViewOnly)
      creator.readOnly = isViewOnly;
  }, [creator, isViewOnly]);
  return missing;
}

function TryAgainButton({
  onRetry,
}: Readonly<{ onRetry: () => Promise<void> }>) {
  const [isRetrying, setIsRetrying] = useState(false);
  const retry = async () => {
    setIsRetrying(true);
    try {
      await onRetry();
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <Button variant="outline" size="sm" disabled={isRetrying} onClick={retry}>
      Try again
    </Button>
  );
}

function Reason({ missing }: Readonly<{ missing: readonly string[] }>) {
  if (!missing.length) return <p>The toolbox does not have them.</p>;

  return (
    <p>
      It uses custom questions that are not loaded ({missing.join(", ")}), so it
      cannot be edited: a save would delete them.
    </p>
  );
}

function Message({
  hasLoadFailed,
  missing,
}: Readonly<{ hasLoadFailed: boolean; missing: readonly string[] }>) {
  const title = hasLoadFailed
    ? "Custom questions could not be loaded"
    : "This form can only be viewed";

  return (
    <>
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <Reason missing={missing} />
      </AlertDescription>
    </>
  );
}

type CustomQuestionsNoticeProps = {
  creator: SurveyCreatorModel | null;
  /** Whether this person may not edit anyway. */
  readOnly?: boolean;
  /** Null when the custom questions could not be loaded. */
  questionClasses: SpecializedSurveyQuestionType[] | null;
  onLoaded: (questionClasses: SpecializedSurveyQuestionType[]) => void;
  /** Puts the survey on the canvas again, when something else than the canvas holds it. */
  reshow?: () => void;
};

/**
 * Says above the canvas that custom questions are not there, and offers to load them again. A survey
 * that uses one can only be looked at, so a save cannot delete it.
 */
export function CustomQuestionsNotice({
  readOnly = false,
  questionClasses,
  ...canvas
}: Readonly<CustomQuestionsNoticeProps>) {
  const missing = useViewOnlyWhileTypesAreMissing(canvas.creator, readOnly);
  const retry = useRetryCustomQuestions(canvas);
  if (questionClasses !== null && !missing.length) return null;

  return (
    <Alert variant="warning" className="mx-6 my-2 w-auto">
      <TriangleAlert />
      <Message hasLoadFailed={questionClasses === null} missing={missing} />
      <AlertAction>
        <TryAgainButton onRetry={retry} />
      </AlertAction>
    </Alert>
  );
}
