import type { Route } from "next";
import { useSearchParams, useRouter } from "next/navigation";
import { useCallback, useRef } from "react";
import { DynamicVariable } from "../types";
import { linkVariables } from "./link-variables";
import type { ResponsePage } from "./response-end";
import { useSubmissionQueue } from "./submission-queue";
import { SubmissionData } from "@/features/submissions/types";
import { SurveyModel } from "survey-react-ui";

interface UseSearchParamsVarsOptions {
  removeAfterProcessing?: boolean;
  debugMode?: boolean;
  /** The link's token (share or test link): the save goes to that submission, not a new one. */
  urlToken?: string;
  page?: ResponsePage;
}

const applySearchParamsToModel = (
  model: SurveyModel,
  searchParams: URLSearchParams,
): {
  variables: Record<string, DynamicVariable>;
  hasChanges: boolean;
} => {
  const variables = linkVariables(searchParams);
  const entries = Object.entries(variables);

  if (entries.length === 0) {
    return { variables: {}, hasChanges: false };
  }

  let hasChanges = false;
  entries.forEach(([key, value]) => {
    hasChanges ||= value !== model.getVariable(key);
    model.setVariable(key, value);
  });

  return { variables, hasChanges };
};

/** Query-string prefill. Call `processSearchParams` / `cleanupUrl` from the survey orchestrator (e.g. useSurveyModel). */
export const useSearchParamsVariables = (
  formId: string,
  options?: UseSearchParamsVarsOptions,
) => {
  const {
    removeAfterProcessing = false,
    debugMode = false,
    urlToken,
    page,
  } = options ?? {};
  const searchParams = useSearchParams();
  const router = useRouter();
  const { enqueueSubmission } = useSubmissionQueue(formId, urlToken, page);
  const hasCleanedUpRef = useRef(false);

  const processSearchParams = useCallback(
    (
      model: SurveyModel,
      onSetVariables?: (vars: Record<string, DynamicVariable>) => void,
    ) => {
      const result = applySearchParamsToModel(model, searchParams);

      if (!result.hasChanges) {
        return;
      }

      onSetVariables?.(result.variables);

      const surveyVars: Record<string, DynamicVariable> = {};
      model.getVariableNames().forEach((name) => {
        surveyVars[name] = model.getVariable(name);
      });

      const submissionData: SubmissionData = {
        metadata: JSON.stringify({
          variables: surveyVars,
          language: model.locale,
        }),
      };
      enqueueSubmission(submissionData);

      if (debugMode) {
        console.log("Search params processed:", {
          originalParams: Object.fromEntries(searchParams.entries()),
          extractedVars: result.variables,
        });
      }
    },
    [searchParams, enqueueSubmission, debugMode],
  );

  const cleanupUrl = useCallback(() => {
    if (!removeAfterProcessing || debugMode || hasCleanedUpRef.current) {
      return;
    }

    const prefillKeys = Object.keys(linkVariables(searchParams));
    if (prefillKeys.length === 0) {
      return;
    }

    const newSearchParams = new URLSearchParams(searchParams);
    prefillKeys.forEach((key) => newSearchParams.delete(key));

    const query = newSearchParams.toString();
    const newUrl = query
      ? `${window.location.pathname}?${query}`
      : window.location.pathname;

    router.replace(newUrl as Route, { scroll: false });
    hasCleanedUpRef.current = true;
  }, [searchParams, router, removeAfterProcessing, debugMode]);

  return { processSearchParams, cleanupUrl };
};
