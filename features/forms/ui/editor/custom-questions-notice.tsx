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
import {
  definitionSource,
  subscribeDefinitionSources,
} from "@/lib/survey-features/survey-design/definition-source";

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

type CustomQuestionsNoticeProps = {
  creator: SurveyCreatorModel | null;
  /** Whether this person may not edit anyway. */
  readOnly?: boolean;
  hasLoadFailed: boolean;
  onRetry: () => Promise<void>;
};

/**
 * Says above the canvas that custom questions are not there, and offers to load them again. A survey
 * that uses one can only be looked at, so a save cannot delete it.
 */
export function CustomQuestionsNotice({
  creator,
  readOnly = false,
  hasLoadFailed,
  onRetry,
}: Readonly<CustomQuestionsNoticeProps>) {
  const [isRetrying, setIsRetrying] = useState(false);
  const missing = useViewOnlyWhileTypesAreMissing(creator, readOnly);
  if (!hasLoadFailed && !missing.length) return null;

  const retry = async () => {
    setIsRetrying(true);
    try {
      await onRetry();
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <Alert variant="warning" className="mx-6 my-2 w-auto">
      <TriangleAlert />
      <AlertTitle>
        {hasLoadFailed
          ? "Custom questions could not be loaded"
          : "This form can only be viewed"}
      </AlertTitle>
      <AlertDescription>
        {missing.length ? (
          <p>
            It uses custom questions that are not loaded ({missing.join(", ")}),
            so it cannot be edited: a save would delete them.
          </p>
        ) : (
          <p>The toolbox does not have them.</p>
        )}
      </AlertDescription>
      <AlertAction>
        <Button variant="outline" size="sm" disabled={isRetrying} onClick={retry}>
          Try again
        </Button>
      </AlertAction>
    </Alert>
  );
}
