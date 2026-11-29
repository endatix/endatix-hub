import type { Route } from "next";
import { useSearchParams, useRouter } from "next/navigation";
import { useCallback, useRef, useEffect } from "react";
import { EMBED_RESERVED_QUERY_PARAMS } from "@/features/embed-form/embed-query-params";
import { DynamicVariable } from "../types";
import { useSubmissionQueue } from "./submission-queue";
import { SubmissionData } from "@/features/submissions/types";
import { SurveyModel } from "survey-react-ui";

interface UseSearchParamsVarsOptions {
  removeAfterProcessing?: boolean;
  debugMode?: boolean;
  urlToken?:string;
  openedSubmissionId?:string;
  partitionedCookie?:boolean;
  frozenVariables?:Record<string,unknown>;
}

const IGNORED_PARAMS = new Set([
  "token",
  "theme",
  "language",
  "lang",
  ...EMBED_RESERVED_QUERY_PARAMS,
]);

const pickPrefillParams = (
  searchParams: URLSearchParams,
  frozen?:Record<string,unknown>,
): Record<string, DynamicVariable> => {
  const variables: Record<string, DynamicVariable> = {};
  const protectedNames = new Set(Object.keys(frozen ?? {}).map(name => name.toLowerCase()));

  searchParams.forEach((value, key) => {
    if (key.length > 0 && !IGNORED_PARAMS.has(key) && !protectedNames.has(key.toLowerCase())) {
      variables[key] = value;
    }
  });

  return variables;
};

const applySearchParamsToModel = (
  model: SurveyModel,
  searchParams: URLSearchParams,
  frozen?:Record<string,unknown>,
): {
  variables: Record<string, DynamicVariable>;
  hasChanges: boolean;
} => {
  const variables = pickPrefillParams(searchParams,frozen);
  const entries = Object.entries(variables);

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
  const { removeAfterProcessing = false, debugMode = false } = options ?? {};
  const searchParams = useSearchParams();
  const router = useRouter();
  const { enqueueSubmission } = useSubmissionQueue(formId,options);
  const hasCleanedUpRef = useRef(false);

  const processSearchParams = useCallback(
    (
      model: SurveyModel,
      onSetVariables?: (vars: Record<string, DynamicVariable>) => void,
    ) => {
      const result = applySearchParamsToModel(model, searchParams, options?.frozenVariables);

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
    [searchParams, enqueueSubmission, debugMode, options?.frozenVariables],
  );

  const cleanupUrl = useCallback(() => {
    if (!removeAfterProcessing || debugMode || hasCleanedUpRef.current) {
      return;
    }

    const prefillKeys = Object.keys(pickPrefillParams(searchParams));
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

export function useBoundPrefill(model:SurveyModel | null, formId:string, target:UseSearchParamsVarsOptions) {
  const {processSearchParams,cleanupUrl} = useSearchParamsVariables(formId,target);
  useEffect(() => {
    if (!model || !target.openedSubmissionId) return;
    processSearchParams(model);
    cleanupUrl();
  },[model,target.openedSubmissionId,processSearchParams,cleanupUrl]);
}
