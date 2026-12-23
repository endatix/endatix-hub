import {
  Model,
  Serializer,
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

/** Other choices to try when the first ones end the form early or leave it blocked. */
const VARIANTS = [0, 1, 2];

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

/** Same form, same answers. Follows the form's own logic. Pure: no network, no dates from the clock. */
export function buildSampleResponse(
  definition: object,
  bind?: BindSurvey,
): SampleResponse {
  const content = withoutSideEffects(definition);
  const unknown = unknownRequiredQuestions(content);
  const walks = VARIANTS.map((variant) => walk(content, variant, bind));
  const passed = walks.filter((each) => each.blockedBy.length === 0);
  const best = passed.find((each) => !each.endedEarly) ?? passed[0] ?? walks[0];
  const blockedBy = [...best.blockedBy, ...unknown];
  return blockedBy.length === 0
    ? { ok: true, data: best.data }
    : { ok: false, blockedBy };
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
};

/** Goes through the form page by page, as a respondent does, and completes it. */
function walk(content: object, variant: number, bind?: BindSurvey): Walk {
  const model = new Model(content);
  model.validationEnabled = false; // a page that cannot be answered must not hide the next one
  bind?.(model);
  try {
    const seen = answerPages(model, variant);
    const endedEarly = model.state === "completed";
    const blockedBy = endedEarly ? seen : answerAgain(model, variant);
    if (!endedEarly) model.doComplete();
    return { data: model.data, blockedBy, endedEarly };
  } finally {
    model.dispose();
  }
}

/** Answers each page on the way, and says what was left open when it was left. */
function answerPages(model: Model, variant: number): BlockingQuestion[] {
  const blockedBy: BlockingQuestion[] = [];
  const answer = (page: PageModel) => {
    settle(model, () => page.questions, variant);
    blockedBy.push(...blockingQuestions([page]));
  };
  if (model.state === "starting") {
    answer(model.startedPage);
    model.start();
  }
  while (model.state === "running") {
    answer(model.currentPage);
    if (!model.nextPage()) break;
  }
  return blockedBy;
}

/** Later answers can reveal an earlier question, so the last look is at the whole form. */
function answerAgain(model: Model, variant: number): BlockingQuestion[] {
  settle(model, () => model.getAllQuestions(), variant);
  const start = model.firstPageIsStartPage ? [model.startedPage] : [];
  return blockingQuestions([...start, ...model.visiblePages]);
}

/** Answers until nothing changes. */
function settle(model: Model, questions: () => Question[], variant: number) {
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const before = JSON.stringify(model.data);
    for (const question of questions()) answerQuestion(question, variant);
    if (JSON.stringify(model.data) === before) return;
  }
}

function answerQuestion(question: Question, variant: number): void {
  if (!question.isVisible || question.isReadOnly) return;
  addFirstEntry(question);
  const parts = partsOf(question);
  if (parts.length > 0) {
    for (const part of parts) answerQuestion(part, variant);
    return;
  }
  if (!question.isEmpty() && question.validate(false)) return;

  for (const answer of sampleAnswers(question, variant)) {
    question.value = answer;
    if (!question.isEmpty() && question.validate(false)) return;
  }
  question.clearValue();
}

/** The questions inside a panel, a matrix, a multiple text or a custom question. */
function partsOf(question: Question): Question[] {
  const { contentQuestion } = question as Question & {
    contentQuestion?: Question;
  };
  return contentQuestion
    ? [contentQuestion]
    : question.getNestedQuestions(true);
}

/** An empty dynamic panel or matrix gets one entry, where a respondent could add it. */
function addFirstEntry(question: Question): void {
  const list = question as Question & {
    canAddPanel?: boolean;
    panelCount?: number;
    canAddRow?: boolean;
    rowCount?: number;
  };
  if (list.panelCount === 0 && list.canAddPanel) list.panelCount = 1;
  if (list.rowCount === 0 && list.canAddRow) list.rowCount = 1;
}

function blockingQuestions(pages: PageModel[]): BlockingQuestion[] {
  return pages
    .filter((page) => !page.validate(false))
    .flatMap((page) => openElements(page));
}

function openElements(page: PageModel): BlockingQuestion[] {
  const open: (Question | PageModel)[] = page.questions.filter(
    (question) => question.isVisible && !question.validate(false),
  );
  if (open.length === 0) open.push(page); // a rule of the page or a panel itself
  return open.map(({ name, processedTitle }) => ({
    name,
    title: toPlainText(processedTitle) || name,
  }));
}

/** survey-core drops a type it does not know, so nothing would say that the question is missing. */
function unknownRequiredQuestions(node: unknown): BlockingQuestion[] {
  if (Array.isArray(node))
    return node.flatMap((each) => unknownRequiredQuestions(each));
  if (!node || typeof node !== "object") return [];
  const { type, name, title, isRequired, ...rest } = node as Record<
    string,
    unknown
  >;
  const nested = [
    rest.pages,
    rest.elements,
    rest.questions,
    rest.templateElements,
  ];
  const isUnknown =
    typeof type === "string" && !Serializer.findClass(type) && isRequired;
  const own = isUnknown
    ? [{ name: String(name), title: toPlainText(String(title ?? name)) }]
    : [];
  return [...own, ...nested.flatMap((each) => unknownRequiredQuestions(each))];
}
