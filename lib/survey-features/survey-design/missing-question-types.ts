import { Model, Serializer, type JsonError } from "survey-core";
import type { SurveyCreatorModel } from "survey-creator-core";

interface LeftOutError {
  type: string;
  baseClassName?: string;
  jsonObj?: { type?: string };
}

/** The designers whose last load of the custom questions failed. */
const withoutCustomQuestions = new WeakSet<SurveyCreatorModel>();

/** `loaded` is null when they could not be loaded. */
export function recordCustomQuestionsLoad(
  creator: SurveyCreatorModel,
  loaded: readonly unknown[] | null,
) {
  if (loaded) withoutCustomQuestions.delete(creator);
  else withoutCustomQuestions.add(creator);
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

/** The matrices whose `cellType` names a question type. On a single-choice matrix it is radio or checkbox. */
const MATRICES_OF_QUESTIONS = new Set(["matrixdynamic", "matrixdropdown"]);

/** The `cellType` values of a matrix of questions and of its columns. */
function cellTypesOf(node: object): string[] {
  const { type, cellType, columns } = node as {
    type?: string;
    cellType?: string;
    columns?: { cellType?: string }[];
  };
  if (!MATRICES_OF_QUESTIONS.has(type ?? "")) return [];

  return [cellType, ...(columns ?? []).map((column) => column.cellType)].filter(
    (name): name is string => !!name && name !== "default",
  );
}

/** SurveyJS reports no error for a column type it does not know: it draws text cells and drops their settings. */
function unknownCellTypes(node: unknown): string[] {
  if (!node || typeof node !== "object") return [];

  return [
    ...cellTypesOf(node).filter((name) => !Serializer.findClass(name)),
    ...Object.values(node).flatMap((value) => unknownCellTypes(value)),
  ];
}

/**
 * The same for a survey that was given to the designer. On the JSON tab the Creator ignores a new
 * survey, so what the canvas reports can be about the one before.
 */
export function missingQuestionTypesOf(
  creator: SurveyCreatorModel,
  survey: object,
): string[] {
  if (!withoutCustomQuestions.has(creator)) return [];

  const leftOut = missingQuestionTypes(
    creator,
    new Model(structuredClone(survey)).jsonErrors,
  );
  return [...new Set([...leftOut, ...unknownCellTypes(survey)])];
}

/** The same for the canvas, which is read only while the custom questions are not loaded. */
export function missingQuestionTypesOfCanvas(
  creator: SurveyCreatorModel,
  canvas: () => object,
): string[] {
  return withoutCustomQuestions.has(creator)
    ? missingQuestionTypesOf(creator, canvas())
    : [];
}
