import type { Question, SurveyModel } from "survey-core";
import { DATA_LIST_PROPERTY_NAME } from "@/lib/survey-features/data-lists/constants";

/** Uploads belong to the response they were made in. */
const UPLOAD_TYPES = new Set(["file", "signaturepad", "audiorecorder"]);

type CarriedAnswer = { type: string; value: unknown; comment?: unknown };
type CarriedAnswers = Record<string, CarriedAnswer>;

const storageKey = (formId: string) => `endatix-carried-answers:${formId}`;

/** Whether the person gave an answer that `keepAnswers` leaves out. */
export function hasUploads(model: SurveyModel): boolean {
  const all = JSON.stringify(model.data);
  return JSON.stringify(withoutUploads(model.data, uploadNames(model))) !== all;
}

/** Keeps the answers in this tab for the response that the next page load starts. */
export function keepAnswers(formId: string, model: SurveyModel): void {
  const names = uploadNames(model);
  const data = withoutUploads(model.data, names) as Record<string, unknown>;
  const answers: CarriedAnswers = {};
  for (const question of model.getAllQuestions()) {
    const name = question.getValueName();
    if (data[name] === undefined) continue;
    answers[name] = {
      type: typeOf(question),
      value: data[name],
      comment: data[name + model.commentSuffix],
    };
  }

  try {
    sessionStorage.setItem(storageKey(formId), JSON.stringify(answers));
  } catch {
    // Blocked or full storage: the new response starts empty.
  }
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
 * Fills in the answers whose question is still in the form, with the same type and choices.
 * @returns Whether the survey now holds any of them.
 */
export function applyAnswers(
  model: SurveyModel,
  answers: CarriedAnswers,
): boolean {
  const matching = model.getAllQuestions().filter((question) => {
    const answer = answers[question.getValueName()];
    return answer && answer.type === typeOf(question);
  });

  const data: Record<string, unknown> = {};
  for (const question of matching) {
    const name = question.getValueName();
    const { value, comment } = answers[name];
    data[name] = value;
    if (comment !== undefined) data[name + model.commentSuffix] = comment;
  }
  model.mergeData(data);

  // Choices that load later are not known yet, so clearing would drop good answers.
  for (const question of matching) {
    if (!hasLateChoices(question)) question.clearIncorrectValues();
  }
  return matching.some((question) => !question.isEmpty());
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
