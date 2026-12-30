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
}: Readonly<{ onRetry: () => Promise<boolean> }>) {
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const retry = async () => {
    setState("loading");
    let hasLoaded = false;
    try {
      hasLoaded = await onRetry();
    } finally {
      setState(hasLoaded ? "idle" : "failed");
    }
  };
  const isLoading = state === "loading";

  return (
    <div className="flex items-center gap-3">
      <Button variant="outline" size="sm" disabled={isLoading} onClick={retry}>
        {isLoading ? "Loading..." : "Try again"}
      </Button>
      <span role="status">
        {state === "failed" && "Still could not be loaded."}
      </span>
    </div>
  );
}

function Reason({ missing }: Readonly<{ missing: readonly string[] }>) {
  if (!missing.length) return <p>The toolbox does not have them.</p>;

  return (
    <p>
      This uses custom questions that are not loaded ({missing.join(", ")}), so
      it cannot be edited: a save would delete them.
    </p>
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
  // Before the Creator there is nothing to load them into.
  if (!canvas.creator || (questionClasses !== null && !missing.length))
    return null;

  return (
    <Alert variant="warning" className="mx-6 my-2 w-auto">
      <TriangleAlert />
      <AlertTitle>Custom questions could not be loaded</AlertTitle>
      <AlertDescription>
        <Reason missing={missing} />
      </AlertDescription>
      <AlertAction>
        <TryAgainButton onRetry={retry} />
      </AlertAction>
    </Alert>
  );
}
