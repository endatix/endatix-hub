import type { JsonError } from "survey-core";

interface LeftOutError {
  type: string;
  baseClassName?: string;
  jsonObj?: { type?: string };
}

let areCustomQuestionsUnavailable = false;

/** Whether the last load of the custom questions failed. */
export function setCustomQuestionsUnavailable(isUnavailable: boolean) {
  areCustomQuestionsUnavailable = isUnavailable;
}

/**
 * The types of the elements SurveyJS left out of a survey because the custom questions did not load.
 * A save from that canvas would delete them. After a successful load there are none: an unknown type
 * is then not something loading again could bring.
 */
export function missingQuestionTypes(
  errors: readonly JsonError[] | undefined,
): string[] {
  if (!areCustomQuestionsUnavailable) return [];

  // An unknown validator or trigger is left out too, but the question stays on the canvas.
  const types = ((errors ?? []) as (JsonError & LeftOutError)[])
    .filter(
      (error) =>
        error.type === "incorrecttypeproperty" &&
        error.baseClassName === "question",
    )
    .map((error) => error.jsonObj?.type)
    .filter((type): type is string => !!type);
  return [...new Set(types)];
}
