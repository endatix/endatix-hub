import { useState, useSyncExternalStore } from "react";
import type { Question } from "survey-core";
import type {
  SurveyCreatorModel,
  TabTranslationPlugin,
} from "survey-creator-core";
import { SURVEY_CREATOR_BUILT_IN_TAB } from "@/lib/survey-js";

const TEXT_FIELD = "input, textarea, [contenteditable='true']";
/** The Creator's inline editor of a title, a description or a choice. */
const TITLE_FIELD = ".svc-string-editor [contenteditable='true']";

/**
 * The text field on the canvas that has focus. The Creator takes the text of a title only when
 * the field loses focus, so until then nothing else knows that the author is typing.
 */
export function fieldInUse() {
  const field = document.activeElement;
  const isOnCanvas = field?.closest("#creator") && field.matches(TEXT_FIELD);
  return isOnCanvas ? field : undefined;
}

function textOf(field: Element) {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
    return field.value;
  // Only `innerText` has the line breaks; jsdom does not know it. An emptied field keeps one break.
  const text = (field as HTMLElement).innerText ?? field.textContent;
  return text === "\n" ? "" : text;
}

/** The surveys that the Creator builds its own fields from: the side panel and the Translations tab. */
function* editorSurveys(creator: SurveyCreatorModel) {
  yield creator.propertyGrid;
  if (creator.activeTab === SURVEY_CREATOR_BUILT_IN_TAB.translation)
    yield creator.getPlugin<TabTranslationPlugin>(creator.activeTab).model
      ?.stringsSurvey;
}

/** Every property the author can edit in those surveys. The cells of a table, such as the choices, are nested. */
function* editableProperties(creator: SurveyCreatorModel) {
  for (const survey of editorSurveys(creator)) {
    const questions = survey?.getAllQuestions() ?? [];
    yield* questions;
    yield* questions.flatMap((question) => question.getNestedQuestions());
  }
}

/** What a side panel field or a translation edits; `undefined` for a search box or an answer in Preview. */
function propertyOf(field: Element, creator: SurveyCreatorModel) {
  for (const property of editableProperties(creator))
    if (property.inputId === field.id) return property;
  return undefined;
}

/** Whether the Creator stores this property only when its field loses focus; it stores most with each key. */
function isStoredOnLeaving(property: Question) {
  return (
    ["text", "comment"].includes(property.getType()) &&
    !property.isInputTextUpdate
  );
}

/** A field whose text the Creator takes on leaving, and what it held when it got focus. */
type OpenField = {
  field: Element;
  before: string;
  property?: Question;
  storedBefore?: string;
};

function storedText(property: Question | undefined) {
  return property && String(property.value ?? "");
}

function openField(creator: SurveyCreatorModel | undefined) {
  const field = fieldInUse();
  if (!field) return undefined;
  const before = textOf(field);
  if (field.matches(TITLE_FIELD)) return { field, before };
  const property = creator && propertyOf(field, creator);
  return property && isStoredOnLeaving(property)
    ? { field, before, property, storedBefore: storedText(property) }
    : undefined;
}

/** Follows the field in use, and whether it holds text that the Creator has not stored yet. */
class TypedText {
  private open?: OpenField;

  constructor(private readonly creator: () => SurveyCreatorModel | undefined) {}

  readonly isTypingNow = () => {
    // A field that is gone from the page has no text to take.
    if (!this.open || this.open.field !== document.activeElement) return false;
    const { field, before, property, storedBefore } = this.open;
    const text = textOf(field);
    // Enter also stores a property, while its field keeps the focus.
    const stored = storedText(property);
    const isUntouched = text === before && stored === storedBefore;
    return !isUntouched && text !== stored;
  };

  readonly watch = (changed: () => void) => {
    const watching = new AbortController();
    const { signal } = watching;
    // On the window, so the Creator has handled the event first: it rewrites a formatted title on focus.
    window.addEventListener("focusin", () => this.enter(changed), { signal });
    window.addEventListener("focusout", () => this.leave(changed), { signal });
    for (const event of ["input", "keyup"])
      window.addEventListener(event, changed, { signal });
    return () => watching.abort();
  };

  private enter(changed: () => void) {
    this.open = openField(this.creator());
    changed();
  }

  private leave(changed: () => void) {
    this.open = undefined;
    // The Creator hands the text over a moment later; "Saved" must not show in between.
    setTimeout(changed);
  }
}

const never = () => false;

/**
 * Whether the field in use holds text that the Creator has not stored yet. Renders again only when
 * that changes, not with each key; `isTypingNow` answers without waiting for a render.
 */
export function useTypedText(creator: () => SurveyCreatorModel | undefined) {
  const [{ watch, isTypingNow }] = useState(() => new TypedText(creator));
  const isTyping = useSyncExternalStore(watch, isTypingNow, never);
  return { isTyping, isTypingNow };
}
