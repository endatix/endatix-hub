import {
  settings,
  type PanelModel,
  type Question,
  type SurveyModel,
} from "survey-core";
import { linkVariables } from "./link-variables";
import { DATA_LIST_PROPERTY_NAME } from "@/lib/survey-features/data-lists/constants";
import { isLoopQuestion } from "@/lib/survey-features/question-loops/utils/collect-loop-questions";
import {
  getAllInstanceQuestions,
  isDynamicPanel,
  walkInstanceQuestions,
} from "@/lib/survey-features/question-loops/utils/panel-tree";

/** Uploads belong to the response they were made in. */
const UPLOAD_TYPES = new Set(["file", "signaturepad", "audiorecorder"]);
/** Their rows can look like files: a form may name its fields "name" and "content". */
const ROW_TYPES = new Set(["paneldynamic", "matrixdynamic"]);

type DynamicPanel = Question & { panels?: PanelModel[] };
type CarriedAnswer = { type: string; value: unknown; comment?: unknown };
type CarriedAnswers = Record<string, CarriedAnswer>;
export type CarriedResponse = {
  keptAt: number;
  /** Who opened the page they were given on. */
  person: string;
  /** The variables of the page's own link. Another link may be another person's. */
  link: string;
  answers: CarriedAnswers;
  /** All that the survey had: answers can depend on one from an earlier link. */
  variables: Record<string, unknown>;
};

/** What a question loop writes into its entries beside the answers. */
const LOOP_KEYS = new Set(["itemValue", "itemText", "loopIndex"]);

/** Long enough to sign in again on the way to the new response. */
const KEPT_MS = 10 * 60 * 1000;

const storageKey = (formId: string) => `endatix-carried-answers:${formId}`;

/** Whether the person gave an answer that `keepAnswers` leaves out. */
export function hasUploads(model: SurveyModel): boolean {
  const names = answerNames(model);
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

/** Keeps the answers and the variables in this tab for the response that the next page load starts. */
export function keepAnswers(
  formId: string,
  person: string,
  model: SurveyModel,
): void {
  keepAgain(formId, {
    person,
    link: currentLink(),
    answers: answersToKeep(model),
    variables: variablesOf(model),
  });
}

/** Keeps for the next page load what this one could not use, from now on. */
export function keepAgain(
  formId: string,
  carried: Omit<CarriedResponse, "keptAt">,
): void {
  const kept: CarriedResponse = { ...carried, keptAt: Date.now() };
  try {
    sessionStorage.setItem(storageKey(formId), JSON.stringify(kept));
  } catch {
    // Blocked or full storage: the new response starts empty.
  }
}

/** SurveyJS ignores the case of a variable's name, and the last value wins. */
function currentLink(): string {
  const { search } = window.location;
  const variables = new Map(
    Object.entries(linkVariables(new URLSearchParams(search))).map(
      ([name, value]) => [name.toLowerCase(), value],
    ),
  );
  return JSON.stringify([...variables].sort(([a], [b]) => a.localeCompare(b)));
}

/** The survey's variables, without the calculated ones, which it works out again. */
export function variablesOf(model: SurveyModel): Record<string, unknown> {
  const calculated = new Set(
    model.calculatedValues.map(({ name }) => name.toLowerCase()),
  );
  const names = model
    .getVariableNames()
    .filter((name) => !calculated.has(name));
  return Object.fromEntries(
    names.map((name) => [name, model.getVariable(name)]),
  );
}

function answersToKeep(model: SurveyModel): CarriedAnswers {
  const names = answerNames(model);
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

/**
 * Reads what was kept, for the same person, on the same link, and soon. Anything else is forgotten. The
 * caller forgets what it used, so that it fills in one response only.
 */
export function readAnswers(
  formId: string,
  person: string | undefined,
): CarriedResponse | undefined {
  try {
    const kept = sessionStorage.getItem(storageKey(formId));
    const carried = kept ? (JSON.parse(kept) as CarriedResponse) : undefined;
    if (carried && isFor(carried, person)) return carried;
  } catch {
    // Blocked or unreadable storage: there is nothing to use.
  }
  forgetAnswers(formId);
  return undefined;
}

export function forgetAnswers(formId: string): void {
  try {
    sessionStorage.removeItem(storageKey(formId));
  } catch {
    // Blocked storage never held them.
  }
}

function isFor(carried: CarriedResponse, person: string | undefined): boolean {
  const age = Date.now() - carried.keptAt;
  // A clock that was set back makes the age negative.
  const isRecent = age >= 0 && age <= KEPT_MS;
  const isSamePerson = person !== undefined && carried.person === person;
  return isRecent && isSamePerson && carried.link === currentLink();
}

/** Sets the kept variables that the page did not set itself. */
export function applyMissingVariables(
  model: SurveyModel,
  variables: CarriedResponse["variables"],
): void {
  const known = new Set(model.getVariableNames());
  for (const [name, value] of Object.entries(variables)) {
    if (!known.has(name)) model.setVariable(name, value);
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
    return answer?.type === typeOf(question);
  });
}

/**
 * As survey-core's own, which also drops the keys of question loops: it takes them for answers without a
 * question. So a dynamic panel with a loop in it is cleared question by question. Read live: clearing one
 * answer may rebuild the loop that repeats for it.
 */
function clearIncorrectValues(question: Question): void {
  if (!isDynamicPanel(question) || !hasLoop(question)) {
    question.clearIncorrectValues();
    return;
  }

  dropUnknownKeys(question);
  for (const panel of question.panels ?? []) {
    for (const nested of panel.questions) clearIncorrectValues(nested);
  }
}

/** What an entry of the panel may hold. */
function knownKeys(question: DynamicPanel): Set<string> {
  const names = panelsSharingValue(question)
    .flatMap((panel) => panel.panels?.[0]?.questions ?? [])
    .map((nested) => nested.getValueName());
  return new Set([
    ...LOOP_KEYS,
    ...names,
    ...names.map((name) => name + settings.commentSuffix),
    ...names.map((name) => name + settings.matrix.totalsSuffix),
  ]);
}

/** Drops the answers whose question is no longer in the panel. */
function dropUnknownKeys(question: DynamicPanel): void {
  const known = knownKeys(question);
  const entries: Record<string, unknown>[] = question.value ?? [];
  const hasUnknown = entries.some((entry) =>
    Object.keys(entry).some((key) => !known.has(key)),
  );
  if (!hasUnknown) return;

  question.value = entries.map((entry) =>
    Object.fromEntries(Object.entries(entry).filter(([key]) => known.has(key))),
  );
}

/** The question and all in it, at every depth. */
function nestedQuestions(question: Question): Question[] {
  return walkInstanceQuestions({ elements: [question] });
}

function hasLoop(question: DynamicPanel): boolean {
  return panelsSharingValue(question)
    .flatMap((panel) => nestedQuestions(panel))
    .some((nested) => isLoopQuestion(nested));
}

/** The question itself, and the dynamic panels that store in the same entries. */
function panelsSharingValue(question: DynamicPanel): DynamicPanel[] {
  const name = question.getValueName();
  return getAllInstanceQuestions(question.survey as SurveyModel)
    .filter((other) => isDynamicPanel(other))
    .filter((other) => other.getValueName() === name);
}

function typeOf(question: Question): string {
  return [question.getType(), question.inputType].filter(Boolean).join(":");
}

function hasLateChoices(question: Question): boolean {
  // survey-core's own list leaves out what is in a dynamic panel inside another one.
  const nested = [
    ...question.getNestedQuestions(),
    ...nestedQuestions(question),
  ];
  return nested.some(
    (each) =>
      Boolean(each.choicesByUrl?.url) ||
      each.choicesLazyLoadEnabled === true ||
      Boolean(each.getPropertyValue(DATA_LIST_PROPERTY_NAME)),
  );
}

function isUploadAnswer(type: string, value: unknown): boolean {
  return (
    UPLOAD_TYPES.has(type) || (!ROW_TYPES.has(type) && isFileAnswer(value))
  );
}

type AnswerNames = { uploads: Set<string>; rows: Set<string> };

/** The names of all questions with uploads or rows, also those in panels and rows the model builds later. */
function answerNames(model: SurveyModel): AnswerNames {
  const names: AnswerNames = { uploads: new Set(), rows: new Set() };
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const { type, cellType, name, valueName } = node as Record<string, unknown>;
    const answerName = String(valueName ?? name);
    if (UPLOAD_TYPES.has(String(type)) || UPLOAD_TYPES.has(String(cellType))) {
      names.uploads.add(answerName);
    }
    if (ROW_TYPES.has(String(type))) names.rows.add(answerName);
    for (const child of Object.values(node)) visit(child);
  };
  visit(model.toJSON());
  return names;
}

function withoutUploads(value: unknown, names: AnswerNames): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => withoutUploads(item, names));
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(
        ([name, answer]) =>
          !names.uploads.has(name) &&
          (names.rows.has(name) || !isFileAnswer(answer)),
      )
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
