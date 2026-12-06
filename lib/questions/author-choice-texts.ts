import { CARRY_FORWARD_ENABLED_PROPERTY } from "@/lib/survey-features/carry-forward/constants";

/**
 * Every choice text and string choice value written in a form definition:
 * `choices`, matrix `rows` and `columns` (a matrix dropdown column's `title`
 * too), rating `rateValues` and drag-categorize `zones`.
 *
 * Hub renders a piped value as rich text only when it is one of these, because
 * then the form author wrote it. Anything else in a piped value (a respondent's
 * answer, a URL parameter, a variable) is shown as plain text.
 *
 * A carry-forward target's `choices` and `rows` are skipped: carry forward
 * writes them into the live model from this respondent's answers, so a value
 * the respondent typed would otherwise pass as the author's.
 */
const ITEM_LIST_KEYS = new Set([
  "choices",
  "rows",
  "columns",
  "rateValues",
  "zones",
]);
const CARRIED_LIST_KEYS = new Set(["choices", "rows"]);

export function collectAuthorChoiceTexts(definition: unknown): Set<string> {
  const texts = new Set<string>();
  visit(definition, texts);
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
  const carried = isCarryForwardTarget(node);
  for (const [key, child] of Object.entries(node)) {
    if (carried && CARRIED_LIST_KEYS.has(key)) {
      continue;
    }
    if (ITEM_LIST_KEYS.has(key) && Array.isArray(child)) {
      child.forEach((choice) => addChoice(choice, texts));
    }
    visit(child, texts);
  }
}

function isCarryForwardTarget(node: object): boolean {
  return (
    (node as Record<string, unknown>)[CARRY_FORWARD_ENABLED_PROPERTY] === true
  );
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
