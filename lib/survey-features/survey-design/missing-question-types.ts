import type { JsonError } from "survey-core";
import type { SurveyCreatorModel } from "survey-creator-core";

interface LeftOutError {
  type: string;
  baseClassName?: string;
  jsonObj?: { type?: string };
}

/** The designers whose last load of the custom questions failed. */
const withoutCustomQuestions = new WeakSet<SurveyCreatorModel>();

export function setCustomQuestionsUnavailable(
  creator: SurveyCreatorModel,
  isUnavailable: boolean,
) {
  if (isUnavailable) withoutCustomQuestions.add(creator);
  else withoutCustomQuestions.delete(creator);
}

/**
 * The types of the elements SurveyJS left out of a survey because the custom questions did not load.
 * A save from that canvas would delete them. After a successful load there are none: an unknown type
 * is then not something loading again could bring.
 */
export function missingQuestionTypes(
  creator: SurveyCreatorModel,
  errors: readonly JsonError[] | undefined = creator.survey?.jsonErrors,
): string[] {
  if (!withoutCustomQuestions.has(creator)) return [];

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
