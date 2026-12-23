import type {
  ItemValue,
  Question,
  QuestionCheckboxModel,
  QuestionMatrixModel,
  QuestionRatingModel,
  QuestionSliderModel,
  QuestionTextModel,
  SurveyValidator,
} from "survey-core";

/** Fixed, so the same form gives the same dates. */
const SAMPLE_DAY = "2026-01-15";
const SAMPLE_TIME = "10:30";

const SAMPLE_TEXT = "Sample answer";

/** Tried in turn on a text question; its own validators choose. */
const TEXT_SHAPES = [
  "sample@example.com",
  "https://example.com",
  "+15555550100",
  "12345",
  "1234567890",
  "1",
  "Sample",
  "ABC",
  SAMPLE_DAY,
];

const TEXT_BY_INPUT_TYPE: Record<string, string> = {
  email: "sample@example.com",
  url: "https://example.com",
  tel: "+15555550100",
  color: "#336699",
  date: SAMPLE_DAY,
  "datetime-local": `${SAMPLE_DAY}T${SAMPLE_TIME}`,
  month: SAMPLE_DAY.slice(0, 7),
  week: "2026-W03",
  time: SAMPLE_TIME,
};

const SAMPLE_NUMBERS = [5, 1, 10, 20, 50, 100, 1000];

/** How many boxes a sample ticks when the question sets no limits. */
const SAMPLE_SELECTION = 2;

type Bounded = SurveyValidator & {
  minValue?: number;
  maxValue?: number;
  minLength?: number;
  maxLength?: number;
};

/**
 * Answers to try on a question, best first; none for a type that needs a person (files, signatures)
 * or that is made of other questions. `variant` moves the pick to another choice.
 */
export function sampleAnswers(question: Question, variant: number): unknown[] {
  return ANSWERS_BY_TYPE[question.getType()]?.(question, variant) ?? [];
}

/** The key names the type, so each picker takes its own question class. */
type AnswerPicker = (question: any, variant: number) => unknown[];

const ANSWERS_BY_TYPE: Record<string, AnswerPicker> = {
  text: textAnswers,
  comment: (question: Question) => [fittedText(question)],
  boolean: booleanAnswers,
  rating: ratingAnswers,
  slider: sliderAnswers,
  radiogroup: oneChoice,
  dropdown: oneChoice,
  buttongroup: oneChoice,
  checkbox: someChoices,
  tagbox: someChoices,
  imagepicker: (question: QuestionCheckboxModel, variant) =>
    question.multiSelect
      ? someChoices(question, variant)
      : oneChoice(question, variant),
  ranking: rankedChoices,
  matrix: matrixAnswers,
};

function textAnswers(question: QuestionTextModel): unknown[] {
  if (question.maskType === "pattern") return [maskedText(question)];
  if (question.inputType === "number" || question.inputType === "range") {
    return numbers(question);
  }
  const typed = TEXT_BY_INPUT_TYPE[question.inputType];
  const bounds = [question.renderedMin, question.renderedMax];
  if (typed) return [typed, ...bounds];
  if (question.maskType !== "none") {
    return [...numbers(question), SAMPLE_DAY];
  }
  return [fittedText(question), ...TEXT_SHAPES, ...numbers(question)];
}

function numbers(question: QuestionTextModel): unknown[] {
  const limits = boundsOf(question).flatMap((bounds) => [
    bounds.minValue,
    bounds.maxValue,
  ]);
  return [
    ...SAMPLE_NUMBERS,
    question.renderedMin,
    question.renderedMax,
    ...limits,
  ]
    .filter((value) => value !== "" && Number.isFinite(Number(value)))
    .map(Number);
}

function boundsOf(question: Question): Bounded[] {
  return question.validators as Bounded[];
}

/** The sample text, as long as the question asks for. */
function fittedText(question: Question & { maxLength?: number }): string {
  const bounds = boundsOf(question);
  const least = Math.max(0, ...bounds.map((each) => each.minLength ?? 0));
  const limits = [question.maxLength, ...bounds.map((each) => each.maxLength)];
  const most = Math.min(
    ...limits.map((limit) => (limit && limit > 0 ? limit : Infinity)),
  );
  return SAMPLE_TEXT.padEnd(least, ` ${SAMPLE_TEXT}`)
    .slice(0, most)
    .replace(/ $/, ".");
}

/** The mask's `9`, `a` and `#` filled in; the question stores it masked or not, as it is set to. */
function maskedText(question: QuestionTextModel): unknown {
  const { pattern } = question.maskSettings as unknown as { pattern: string };
  question.inputValue = pattern.replaceAll(/[9#]/g, "5").replaceAll("a", "b");
  return question.value;
}

function booleanAnswers(
  question: Question & { valueTrue?: unknown; valueFalse?: unknown },
  variant: number,
): unknown[] {
  const answers = [question.valueTrue ?? true, question.valueFalse ?? false];
  return rotated(answers, variant);
}

/** The best rating but one, which reads like a real answer. */
function ratingAnswers(question: QuestionRatingModel, variant: number) {
  const values = question.visibleRateValues.map((item) => item.value);
  return rotated(values.reverse(), variant + 1);
}

function sliderAnswers(question: QuestionSliderModel): unknown[] {
  const { renderedMin: min, renderedMax: max, step } = question;
  const at = (share: number) =>
    min + Math.round(((max - min) * share) / (step || 1)) * (step || 1);
  if (question.sliderType === "range") return [[at(0.25), at(0.75)]];
  return [at(0.5), min, max];
}

function oneChoice(question: Question, variant: number): unknown[] {
  return rotated(choiceValues(question), variant);
}

function someChoices(question: QuestionCheckboxModel, variant: number) {
  const values = rotated(choiceValues(question), variant);
  if (values.length === 0) return [];
  const count = selectionSize(question, SAMPLE_SELECTION);
  return [values.slice(0, count), values.slice(0, 1)];
}

function rankedChoices(question: QuestionCheckboxModel, variant: number) {
  const values = rotated(choiceValues(question), variant);
  if (values.length === 0) return [];
  return [values.slice(0, selectionSize(question, values.length))];
}

function selectionSize(question: QuestionCheckboxModel, wanted: number) {
  const { minSelectedChoices: least, maxSelectedChoices: most } = question;
  return Math.min(Math.max(wanted, least), most > 0 ? most : Infinity);
}

/** The author's own choices that can be picked; not Other, None, Select all and the like. */
function choiceValues(question: Question): unknown[] {
  const { visibleChoices } = question as Question & {
    visibleChoices: (ItemValue & { isExclusive?: boolean })[];
  };
  return visibleChoices
    .filter((item) => item.isEnabled && !item.isExclusive)
    .filter((item) => !isBuiltIn(question, item))
    .map((item) => item.value);
}

const BUILT_IN_CHOICES = [
  "otherItem",
  "noneItem",
  "refuseItem",
  "dontKnowItem",
  "selectAllItem",
  "newItem",
] as const;

function isBuiltIn(question: Question, item: ItemValue): boolean {
  const builtIns = question as unknown as Record<string, unknown>;
  return BUILT_IN_CHOICES.some((name) => builtIns[name] === item);
}

/** One column per row, the next one for each next row, so "unique per row" holds too. */
function matrixAnswers(question: QuestionMatrixModel, variant: number) {
  const columns = question.visibleColumns.map((column) => column.value);
  if (columns.length === 0) return [];
  const cell = (index: number) => {
    const column = columns[(index + variant) % columns.length];
    return question.cellType === "checkbox" ? [column] : column;
  };
  return [
    Object.fromEntries(
      question.visibleRows.map((row, index) => [row.name, cell(index)]),
    ),
  ];
}

function rotated<T>(values: readonly T[], by: number): T[] {
  if (values.length === 0) return [];
  const start = by % values.length;
  return [...values.slice(start), ...values.slice(0, start)];
}
