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

/** Fixed, so the same form gives the same dates. The older ones pass an age check. */
const SAMPLE_DAYS = ["2026-01-15", "1990-05-20", "2035-09-10"];
const SAMPLE_TIME = "10:30";

const SAMPLE_TEXT = "Sample answer";

/** Tried in turn on a text question; its own validators choose. */
const TEXT_SHAPES = [
  "sample@example.com",
  "https://example.com",
  "+15555550100",
  "5555550100",
  "12345",
  "1",
  "Sample",
  "ABC",
  SAMPLE_DAYS[0],
];

const TEXT_BY_INPUT_TYPE: Record<string, string[]> = {
  email: ["sample@example.com", "second@example.com", "a@b.co"],
  url: ["https://example.com", "https://example.org"],
  tel: ["+15555550100", "5555550100", "+15555550101"],
  color: ["#336699", "#993366"],
  date: SAMPLE_DAYS,
  "datetime-local": SAMPLE_DAYS.map((day) => `${day}T${SAMPLE_TIME}`),
  month: SAMPLE_DAYS.map((day) => day.slice(0, 7)),
  week: ["2026-W03", "1990-W20"],
  time: [SAMPLE_TIME, "14:45"],
};

/** What fills a date mask, by its letters. */
const DATE_PARTS: Record<string, string> = {
  yyyy: "2026",
  yy: "26",
  mm: "01",
  m: "1",
  dd: "15",
  d: "15",
  HH: "10",
  H: "10",
  hh: "10",
  h: "10",
  MM: "30",
  ss: "00",
  TT: "AM",
  tt: "am",
};

/** Starts with a likely age, which is what most limits on a number ask for. */
const SAMPLE_NUMBERS = [30, 5, 60, 1, 100, 1000, 12345];

/** How many boxes a sample ticks when the question sets no limits. */
const SAMPLE_SELECTION = 2;

type Bounded = SurveyValidator & {
  minValue?: number;
  maxValue?: number;
  minLength?: number;
  maxLength?: number;
  minCount?: number;
  maxCount?: number;
};

type Mask = {
  pattern?: string;
  /** A date mask's own pattern, else the one of the form's language. */
  activePattern?: string;
  min?: number;
  max?: number;
};

/**
 * Answers to try on a question, best first; none for a type that needs a person (files, signatures)
 * or that is made of other questions. `variant` moves the pick to another one.
 */
export function sampleAnswers(question: Question, variant: number): unknown[] {
  return ANSWERS_BY_TYPE[question.getType()]?.(question, variant) ?? [];
}

/** The key names the type, so each picker takes its own question class. */
type AnswerPicker = (question: any, variant: number) => unknown[];

const ANSWERS_BY_TYPE: Record<string, AnswerPicker> = {
  text: textAnswers,
  comment: (question: Question, variant) => [fittedText(question, variant)],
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
  dragcategorize: categorizedItems,
};

function textAnswers(question: QuestionTextModel, variant: number): unknown[] {
  if (["pattern", "datetime"].includes(question.maskType)) {
    return maskedText(question);
  }
  const isNumber =
    question.maskType !== "none" ||
    ["number", "range"].includes(question.inputType);
  if (isNumber) return numbers(question, variant);

  const typed = TEXT_BY_INPUT_TYPE[question.inputType];
  const answers = typed
    ? [...rotated(typed, variant), question.renderedMin, question.renderedMax]
    : [
        fittedText(question, variant),
        ...TEXT_SHAPES,
        ...numbers(question, variant),
      ];
  const most = longest(question);
  return answers.filter((answer) => String(answer ?? "").length <= most);
}

function numbers(question: QuestionTextModel, variant: number): unknown[] {
  const mask = question.maskSettings as unknown as Mask;
  const limits = boundsOf(question).flatMap((bounds) => [
    bounds.minValue,
    bounds.maxValue,
  ]);
  const least = Number(mask?.min ?? -Infinity);
  const most = Number(mask?.max ?? Infinity);
  return [
    ...rotated(SAMPLE_NUMBERS, variant),
    question.renderedMin,
    question.renderedMax,
    ...limits,
    mask?.min,
    mask?.max,
  ]
    .filter((value) => value !== "" && value !== null)
    .map(Number)
    .filter(
      (value) => Number.isFinite(value) && value >= least && value <= most,
    );
}

function boundsOf(question: Question): Bounded[] {
  return question.validators as Bounded[];
}

/** The sample text, as long as the question asks for; numbered from the second variant on. */
function fittedText(question: Question, variant: number): string {
  const least = Math.max(
    0,
    ...boundsOf(question).map((each) => each.minLength ?? 0),
  );
  const text = variant > 0 ? `${variant + 1}. ${SAMPLE_TEXT}` : SAMPLE_TEXT;
  return text
    .padEnd(least, ` ${SAMPLE_TEXT}`)
    .slice(0, longest(question))
    .replace(/ $/, ".");
}

/** The longest text the question takes, or Infinity. */
function longest(question: Question & { maxLength?: number }): number {
  const limits = boundsOf(question).map((each) => each.maxLength);
  return Math.min(
    ...[question.maxLength, ...limits].map((limit) =>
      limit && limit > 0 ? limit : Infinity,
    ),
  );
}

/**
 * The mask filled in; the question stores it masked or not, as it is set to. None without a
 * pattern: such a mask takes no typing.
 */
function maskedText(question: QuestionTextModel): unknown[] {
  const mask = question.maskSettings as unknown as Mask;
  const isDate = question.maskType === "datetime";
  const pattern = isDate ? mask.activePattern : mask.pattern;
  if (!pattern) return [];
  question.inputValue = isDate
    ? pattern.replaceAll(/([a-z])\1*/gi, (part) => DATE_PARTS[part] ?? part)
    : pattern.replaceAll(
        /\\(.)|[9#a]/g,
        (part, literal) => literal ?? (part === "a" ? "b" : "5"),
      );
  return [question.value];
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
  return rotated(values.toReversed(), variant + 1);
}

function sliderAnswers(question: QuestionSliderModel): unknown[] {
  const { renderedMin: min, renderedMax: max } = question;
  const step = question.step || 1;
  const steps = (length: number) => Math.round(length / step) * step;
  if (question.sliderType !== "range") return [min + steps((max - min) / 2)];
  const half = Math.max(steps((max - min) / 2), question.minRangeLength || 0);
  const length = Math.min(half, question.maxRangeLength || Infinity);
  return [[min, min + length]];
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
  const bounds = boundsOf(question);
  const least = [
    question.minSelectedChoices,
    ...bounds.map((each) => each.minCount ?? 0),
  ];
  const most = [
    question.maxSelectedChoices,
    ...bounds.map((each) => each.maxCount ?? 0),
  ].filter((limit) => limit > 0);
  return Math.min(Math.max(wanted, ...least), ...most);
}

/** Each item in the next zone, within what a zone holds. */
function categorizedItems(
  question: Question & {
    zones: { value: string; minItems?: number; maxItems?: number }[];
  },
): unknown[] {
  const { zones } = question;
  if (zones.length === 0) return [];
  const placed = new Map(zones.map((zone) => [zone, [] as unknown[]]));
  for (const item of choiceValues(question)) {
    const open = zones.filter(
      (zone) => placed.get(zone)!.length < (zone.maxItems || Infinity),
    );
    const short = (zone: (typeof zones)[number]) =>
      placed.get(zone)!.length - (zone.minItems ?? 0);
    const next = open.toSorted((one, other) => short(one) - short(other))[0];
    if (next) placed.get(next)!.push(item);
  }
  return [
    Object.fromEntries(
      zones.map((zone) => [zone.value, placed.get(zone)] as const),
    ),
  ];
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
  const rows = question.visibleRows.map((row, index) => [
    row.name,
    cell(index),
  ]);
  const kept = question.value as object | undefined; // a default for some of the rows
  return [{ ...Object.fromEntries(rows), ...kept }, Object.fromEntries(rows)];
}

function rotated<T>(values: readonly T[], by: number): T[] {
  if (values.length === 0) return [];
  const start = by % values.length;
  return [...values.slice(start), ...values.slice(0, start)];
}
