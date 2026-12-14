import { CARRY_FORWARD_ENABLED_PROPERTY } from "@/lib/survey-features/carry-forward/constants";
import { isChoiceSourceSectionAvailable } from "@/lib/survey-features/infrastructure/choice-source-mutual-exclusion";
import type { ISurvey, SurveyModel } from "survey-core";

/**
 * Every choice text and string choice value written in a form definition:
 * `choices`, matrix `rows` and `columns` (a matrix dropdown column's `title`
 * too), rating `rateValues` and drag-categorize `zones`.
 *
 * Hub renders a piped value as rich text only when it is one of these, because
 * then the form author wrote it. Anything else in a piped value (a respondent's
 * answer, a URL parameter, a variable) is shown as plain text.
 *
 * A carry-forward target's `choices` (when no other choice source wins) and a
 * carry-forward matrix's `rows` are skipped: carry forward writes them into
 * the live model from this respondent's answers, so a value the respondent
 * typed would otherwise pass as the author's. A grid-mode matrix with the flag
 * keeps its rows at runtime but loses them here too, which only makes them
 * plain.
 */
const ITEM_LIST_KEYS = new Set([
  "choices",
  "rows",
  "columns",
  "rateValues",
  "zones",
]);
const NO_KEYS: ReadonlySet<string> = new Set();
const CARRIED_ROWS: ReadonlySet<string> = new Set(["rows"]);
const CARRIED_LISTS: ReadonlySet<string> = new Set(["choices", "rows"]);

export function collectAuthorChoiceTexts(definition: unknown): Set<string> {
  const texts = new Set<string>();
  visit(definition, texts);
  return texts;
}

const authorTextsBySurvey = new WeakMap<object, Set<string>>();

/** True when the survey's definition holds `value` as a choice text the author wrote. */
export function isAuthorText(survey: ISurvey | null, value: string): boolean {
  return authorTextsOf(survey).has(value);
}

function authorTextsOf(survey: ISurvey | null): Set<string> {
  if (!survey) {
    return new Set();
  }
  let texts = authorTextsBySurvey.get(survey);
  if (!texts) {
    texts = collectAuthorChoiceTexts((survey as SurveyModel).toJSON());
    authorTextsBySurvey.set(survey, texts);
  }
  return texts;
}

function visit(node: unknown, texts: Set<string>): void {
  if (Array.isArray(node)) {
    node.forEach((child) => visit(child, texts));
    return;
  }
  if (!node || typeof node !== "object") {
    return;
  }
  const carried = carriedListKeys(node);
  for (const [key, child] of Object.entries(node)) {
    if (carried.has(key)) {
      continue;
    }
    if (ITEM_LIST_KEYS.has(key) && Array.isArray(child)) {
      child.forEach((choice) => addChoice(choice, texts));
    }
    visit(child, texts);
  }
}

/** The lists carry forward fills at runtime, by the rules its sync runs on. */
function carriedListKeys(node: object): ReadonlySet<string> {
  const question = node as Record<string, unknown>;
  if (question[CARRY_FORWARD_ENABLED_PROPERTY] !== true) {
    return NO_KEYS;
  }
  return isChoiceSourceSectionAvailable(question)
    ? CARRIED_LISTS
    : CARRIED_ROWS;
}

function addChoice(choice: unknown, texts: Set<string>): void {
  if (typeof choice === "string") {
    texts.add(choice);
    return;
  }
  if (!choice || typeof choice !== "object") {
    return;
  }
  const { value, text, title } = choice as Record<string, unknown>;
  addStrings([value], texts);
  addStrings(localizedStrings(text), texts);
  addStrings(localizedStrings(title), texts);
}

function localizedStrings(text: unknown): unknown[] {
  return text && typeof text === "object" ? Object.values(text) : [text];
}

function addStrings(candidates: unknown[], texts: Set<string>): void {
  candidates.forEach((candidate) => {
    if (typeof candidate === "string") {
      texts.add(candidate);
    }
  });
}
