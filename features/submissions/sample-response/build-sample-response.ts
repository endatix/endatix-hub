import {
  Model,
  type PageModel,
  type Question,
  type SurveyModel,
} from "survey-core";
import { toPlainText } from "@/lib/survey-features/data-lists/utils/survey-localized-text";
import { sampleAnswers } from "./sample-answers";

export type BlockingQuestion = { name: string; title: string };

export type SampleResponse =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; blockedBy: BlockingQuestion[] };

/** Binds the form's features (loops, carry forward) to a new model, as the respondent page does. */
export type BindSurvey = (model: SurveyModel) => void;

/** One way through the form: which choices to take, and whether to answer what may be left empty. */
type Attempt = { shift: number; isRequiredOnly: boolean };

/** Other choices get past a question that ends the form early or that needs a person. */
const SHIFTS = [0, 1, 2, 3];

/** Each attempt takes longer on a larger form, so from this size on it gets fewer. */
const QUESTIONS_FOR_ALL_SHIFTS = 100;

/** Answers reveal questions, and those reveal more. A form that never settles stops here. */
const MAX_PASSES = 10;

/**
 * What would send a request, set a cookie, leave the page, move on by itself or shuffle. Remote
 * choices go too: a required question that needs them is reported instead.
 */
const LEFT_OUT = new Set([
  "autoAdvanceEnabled",
  "choicesByUrl",
  "choicesOrder",
  "cookieName",
  "goNextPageAutomatic",
  "navigateToUrl",
  "navigateToUrlOnCondition",
  "questionOrder",
  "questionsOnPageMode",
  "questionsOrder",
  "randomizeLoop",
  "rowOrder",
  "rowsOrder",
  "surveyPostId",
]);

/**
 * Same form, same answers. Follows the form's own logic. Pure: no network, and no dates from the
 * clock but those the form itself asks for, such as `today()`.
 */
export function buildSampleResponse(
  definition: object,
  bind?: BindSurvey,
): SampleResponse {
  const content = withoutSideEffects(definition);
  const walks: Walk[] = [];
  for (const attempt of attemptsFor(content)) {
    const walked = walk(content, attempt, bind);
    walks.push(walked);
    if (walked.blockedBy.length === 0 && !walked.endedEarly) break;
  }
  const passed = walks.filter((each) => each.blockedBy.length === 0);
  const best = passed.find((each) => !each.endedEarly) ?? passed[0];
  return best
    ? { ok: true, data: best.data }
    : { ok: false, blockedBy: fewestBlockers(walks) };
}

/** Tried in turn. Leaving optional questions empty comes last: it gets past what they reveal. */
function attemptsFor(content: object): Attempt[] {
  const { length } = new Model(content).getAllQuestions(false, false, true);
  const share = QUESTIONS_FOR_ALL_SHIFTS / Math.max(length, 1);
  const shifts = SHIFTS.slice(
    0,
    Math.max(1, Math.floor(SHIFTS.length * share)),
  );
  return [false, true].flatMap((isRequiredOnly) =>
    shifts.map((shift) => ({ shift, isRequiredOnly })),
  );
}

/** With optional questions left empty, what still blocks is what a respondent cannot skip. */
function fewestBlockers(walks: Walk[]): BlockingQuestion[] {
  return walks
    .filter((each) => each.isRequiredOnly)
    .map((each) => each.blockedBy)
    .reduce((fewest, each) => (each.length < fewest.length ? each : fewest));
}

function withoutSideEffects(definition: object): object {
  return JSON.parse(
    JSON.stringify(definition, (key, value) =>
      LEFT_OUT.has(key) ? undefined : value,
    ),
  );
}

type Walk = {
  data: Record<string, unknown>;
  blockedBy: BlockingQuestion[];
  endedEarly: boolean;
  isRequiredOnly: boolean;
};

/** Goes through the form page by page, as a respondent does, and completes it. */
function walk(content: object, attempt: Attempt, bind?: BindSurvey): Walk {
  const model = new Model(content);
  model.validationEnabled = false; // a page that cannot be answered must not hide the next one
  bind?.(model);
  try {
    const { pages, blockedBy } = answerPages(model, attempt);
    const endedEarly = model.state === "completed";
    if (!endedEarly) {
      // A later answer can reveal a question on an earlier page. A page a trigger skipped stays out.
      settle(model, pages, attempt);
      blockedBy.splice(0, Infinity, ...blockingQuestions(pages));
      model.doComplete();
    }
    const { isRequiredOnly } = attempt;
    return { data: model.data, blockedBy, endedEarly, isRequiredOnly };
  } finally {
    model.dispose();
  }
}

/** Answers each page on the way. Returns the pages it went through and what was left open on them. */
function answerPages(model: Model, attempt: Attempt) {
  const pages: PageModel[] = [];
  const blockedBy: BlockingQuestion[] = [];
  const answer = (page: PageModel) => {
    pages.push(page);
    settle(model, [page], attempt);
    blockedBy.push(...blockingQuestions([page]));
  };
  if (model.state === "starting") {
    answer(model.startedPage);
    model.start();
  }
  while (model.state === "running" && !pages.includes(model.currentPage)) {
    const page: PageModel = model.currentPage;
    answer(page);
    const hasJumped = model.currentPage !== page; // a skip trigger ran on the answer
    if (!hasJumped && !model.nextPage()) break;
  }
  return { pages, blockedBy };
}

/** Answers until nothing changes. */
function settle(model: Model, pages: PageModel[], attempt: Attempt) {
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const before = JSON.stringify(model.data);
    for (const page of pages) answerPage(page, attempt);
    if (JSON.stringify(model.data) === before) return;
  }
}

function answerPage(page: PageModel, attempt: Attempt): void {
  for (const question of page.questions) answerQuestion(question, attempt);
  // A required panel wants any one answer, and none of its questions says so.
  const panels = emptyRequiredPanels(page);
  for (const question of panels.flatMap((panel) => panel.questions)) {
    answerQuestion(question, { ...attempt, isRequiredOnly: false });
  }
}

function emptyRequiredPanels(page: PageModel) {
  const survey = page.survey as SurveyModel;
  const panels = survey.getAllPanels() as unknown as PageModel[];
  return panels.filter(
    (panel) =>
      panel.page === page &&
      panel.isRequired &&
      panel.isVisible &&
      panel.questions.every((question) => question.isEmpty()),
  );
}

function answerQuestion(question: Question, attempt: Attempt): void {
  if (!question.isVisible || question.isReadOnly) return;
  if (attempt.isRequiredOnly && question.validate(false)) return;
  if (isList(question)) answerList(question, attempt);
  else if (partsOf(question).length > 0) answerParts(question, attempt);
  else answerOne(question, shiftOf(question, attempt));
}

/** Keeps a default that is valid, else tries the sample answers; leaves it empty when none fits. */
function answerOne(question: Question, shift: number): void {
  const isAnswered = () => !question.isEmpty() && question.validate(false);
  if (isAnswered()) return;
  for (const answer of sampleAnswers(question, shift)) {
    question.value = answer;
    if (isAnswered()) return;
  }
  question.clearValue();
}

/** Later attempts move each question by its own amount, so two questions can take different turns. */
function shiftOf(question: Question, { shift }: Attempt): number {
  if (shift < 2) return shift;
  const letters = Array.from(question.name, (letter) => letter.codePointAt(0)!);
  const hash = letters.reduce((sum, code) => (sum * 31 + code) % 9973, shift);
  return Math.floor(hash / shift);
}

type ListQuestion = Question & {
  canAddPanel?: boolean;
  panelCount?: number;
  canAddRow?: boolean;
  rowCount?: number;
};

function isList(question: Question): question is ListQuestion {
  return ["paneldynamic", "matrixdynamic"].includes(question.getType());
}

/** An empty list gets one entry where a respondent could add it, unless that needs a person. */
function answerList(list: ListQuestion, attempt: Attempt): void {
  const count = list.getType() === "paneldynamic" ? "panelCount" : "rowCount";
  const canAdd = count === "panelCount" ? list.canAddPanel : list.canAddRow;
  const wasEmpty = list[count] === 0;
  const couldStayEmpty = wasEmpty && list.validate(false);
  if (wasEmpty && canAdd) list[count] = 1;
  answerParts(list, attempt);
  if (couldStayEmpty && !list.validate(false)) list[count] = 0;
}

function answerParts(question: Question, attempt: Attempt): void {
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const before = JSON.stringify(question.value);
    const seen = new Map<string, number>();
    for (const part of partsOf(question)) {
      // The next row takes the next answer, for columns and keys that must differ.
      const row = seen.get(part.name) ?? 0;
      seen.set(part.name, row + 1);
      answerQuestion(part, { ...attempt, shift: attempt.shift + row });
    }
    if (JSON.stringify(question.value) === before) return;
  }
}

/** The questions inside a panel, a matrix, a multiple text or a custom question. */
function partsOf(question: Question): Question[] {
  const { contentQuestion, visiblePanels } = question as Question & {
    contentQuestion?: Question;
    visiblePanels?: { questions: Question[] }[];
  };
  if (contentQuestion) return [contentQuestion];
  return (
    visiblePanels?.flatMap((panel) => panel.questions) ??
    question.getNestedQuestions(true)
  );
}

function blockingQuestions(pages: PageModel[]): BlockingQuestion[] {
  const open = pages
    .filter((page) => page.isVisible && !page.validate(false))
    .flatMap((page) => openElements(page));
  const byName = new Map(open.map((element) => [element.name, element]));
  return [...byName.values()].map(({ name, processedTitle }) => ({
    name,
    title: toPlainText(processedTitle) || name,
  }));
}

function openElements(page: PageModel): (Question | PageModel)[] {
  const questions = page.questions.flatMap((question) => openParts(question));
  if (questions.length > 0) return questions;
  const panels = emptyRequiredPanels(page);
  return panels.length > 0 ? panels : [page];
}

/** The innermost questions that are not valid; a list itself when only its own rule is broken. */
function openParts(question: Question): Question[] {
  if (!question.isVisible || question.validate(false)) return [];
  const { contentQuestion } = question as { contentQuestion?: Question };
  const parts = contentQuestion ? [] : partsOf(question);
  const open = parts.flatMap((part) => openParts(part));
  return open.length > 0 ? open : [question];
}
