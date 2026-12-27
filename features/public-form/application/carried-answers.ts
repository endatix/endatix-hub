import type { Question, SurveyModel } from "survey-core";
import { DATA_LIST_PROPERTY_NAME } from "@/lib/survey-features/data-lists/constants";
import { isLoopQuestion } from "@/lib/survey-features/question-loops/utils/collect-loop-questions";

/** Uploads belong to the response they were made in. */
const UPLOAD_TYPES = new Set(["file", "signaturepad", "audiorecorder"]);

type CarriedAnswer = { type: string; value: unknown; comment?: unknown };
type CarriedAnswers = Record<string, CarriedAnswer>;

/** What a question loop writes into its entries beside the answers. survey-core takes them for answers without a question. */
const LOOP_KEYS = ["itemValue", "itemText", "loopIndex"];

const storageKey = (formId: string) => `endatix-carried-answers:${formId}`;

/** Whether the person gave an answer that `keepAnswers` leaves out. */
export function hasUploads(model: SurveyModel): boolean {
  const names = uploadNames(model);
  return model.getAllQuestions().some((question) => {
    const value = model.data[question.getValueName()];
    return (
      value !== undefined &&
      (isUploadAnswer(question.getType(), value) ||
        JSON.stringify(withoutUploads(value, names)) !== JSON.stringify(value))
    );
  });
}

/** Whether `keepAnswers` would keep anything. */
export function hasAnswersToKeep(model: SurveyModel): boolean {
  return Object.keys(answersToKeep(model)).length > 0;
}

/** Keeps the answers in this tab for the response that the next page load starts. */
export function keepAnswers(formId: string, model: SurveyModel): void {
  const answers = answersToKeep(model);
  try {
    sessionStorage.setItem(storageKey(formId), JSON.stringify(answers));
  } catch {
    // Blocked or full storage: the new response starts empty.
  }
}

function answersToKeep(model: SurveyModel): CarriedAnswers {
  const names = uploadNames(model);
  const answers: CarriedAnswers = {};
  for (const question of model.getAllQuestions()) {
    const name = question.getValueName();
    const value = model.data[name];
    const comment = model.data[name + model.commentSuffix];
    const isKept = !isUploadAnswer(question.getType(), value);
    if (isKept && (value !== undefined || comment !== undefined)) {
      answers[name] = {
        type: typeOf(question),
        value: withoutUploads(value, names),
        comment,
      };
    }
  }
  return answers;
}

/** Reads the kept answers and forgets them, so they are used once. */
export function takeAnswers(formId: string): CarriedAnswers | undefined {
  try {
    const kept = sessionStorage.getItem(storageKey(formId));
    sessionStorage.removeItem(storageKey(formId));
    return kept ? (JSON.parse(kept) as CarriedAnswers) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Fills in the answers whose question is still in the form, with the same type. Call `dropMisfits`
 * once the loops are bound and the variables are set: both decide which answers fit.
 */
export function applyAnswers(
  model: SurveyModel,
  answers: CarriedAnswers,
): void {
  const data: Record<string, unknown> = {};
  for (const question of matchingQuestions(model, answers)) {
    const name = question.getValueName();
    const { value, comment } = answers[name];
    if (value !== undefined) data[name] = value;
    if (comment !== undefined) data[name + model.commentSuffix] = comment;
  }
  model.mergeData(data);
}

/**
 * Drops the filled in answers that the form no longer offers.
 * @returns Whether the survey still holds any of them.
 */
export function dropMisfits(
  model: SurveyModel,
  answers: CarriedAnswers,
): boolean {
  const matching = matchingQuestions(model, answers);
  for (const question of matching) {
    // Choices that load later are not known yet, so clearing would drop good answers.
    if (!hasLateChoices(question)) clearIncorrectValues(question);
  }
  return matching.some((question) => !question.isEmpty());
}

function matchingQuestions(
  model: SurveyModel,
  answers: CarriedAnswers,
): Question[] {
  return model.getAllQuestions().filter((question) => {
    const answer = answers[question.getValueName()];
    return answer && answer.type === typeOf(question);
  });
}

function clearIncorrectValues(question: Question): void {
  const hasLoop = [question, ...question.getNestedQuestions()].some((each) =>
    isLoopQuestion(each),
  );
  // A copy: survey-core clears the entries in place.
  const before = hasLoop ? structuredClone(question.value) : undefined;
  question.clearIncorrectValues();
  if (hasLoop) question.value = withLoopKeys(question.value, before);
}

/** Puts the loops' own keys back, at every depth. Clearing keeps the entries and their order. */
function withLoopKeys(value: unknown, before: unknown): unknown {
  if (Array.isArray(value) && Array.isArray(before)) {
    return value.map((item, index) => withLoopKeys(item, before[index]));
  }
  if (!isRecord(value) || !isRecord(before)) return value;

  const kept = LOOP_KEYS.filter((key) => key in before);
  return {
    ...Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        withLoopKeys(item, before[key]),
      ]),
    ),
    ...Object.fromEntries(kept.map((key) => [key, before[key]])),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function typeOf(question: Question): string {
  return [question.getType(), question.inputType].filter(Boolean).join(":");
}

function hasLateChoices(question: Question): boolean {
  return [question, ...question.getNestedQuestions()].some(
    (each) =>
      Boolean(each.choicesByUrl?.url) ||
      each.choicesLazyLoadEnabled === true ||
      Boolean(each.getPropertyValue(DATA_LIST_PROPERTY_NAME)),
  );
}

function isUploadAnswer(type: string, value: unknown): boolean {
  return UPLOAD_TYPES.has(type) || isFileAnswer(value);
}

/** The names of all upload questions, also those in panels and rows the model builds later. */
function uploadNames(model: SurveyModel): ReadonlySet<string> {
  const names = new Set<string>();
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const { type, cellType, name, valueName } = node as Record<string, unknown>;
    if (UPLOAD_TYPES.has(String(type)) || UPLOAD_TYPES.has(String(cellType))) {
      names.add(String(valueName ?? name));
    }
    for (const child of Object.values(node)) visit(child);
  };
  visit(model.toJSON());
  return names;
}

function withoutUploads(value: unknown, names: ReadonlySet<string>): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => withoutUploads(item, names));
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([name, answer]) => !names.has(name) && !isFileAnswer(answer))
      .map(([name, answer]) => [name, withoutUploads(answer, names)]),
  );
}

/** A file answer in a custom question, whose inner questions the survey's JSON does not list. */
function isFileAnswer(answer: unknown): boolean {
  return (
    Array.isArray(answer) &&
    answer.length > 0 &&
    answer.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        "content" in item &&
        "name" in item,
    )
  );
}
