import { useCallback, useSyncExternalStore } from "react";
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

/** What a side panel field or a translation edits; `undefined` for a search box or an answer in Preview. */
function propertyOf(field: Element, creator: SurveyCreatorModel) {
  for (const survey of editorSurveys(creator))
    for (const question of survey?.getAllQuestions() ?? [])
      // The cells of a table, such as the values of the choices, are nested.
      for (const property of [question, ...question.getNestedQuestions()])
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
type OpenField = { field: Element; before: string; property?: Question };
let open: OpenField | undefined;

function openField(creator: SurveyCreatorModel | undefined) {
  const field = fieldInUse();
  if (!field) return undefined;
  const before = textOf(field);
  if (field.matches(TITLE_FIELD)) return { field, before };
  const property = creator && propertyOf(field, creator);
  return property && isStoredOnLeaving(property)
    ? { field, before, property }
    : undefined;
}

function isTypingNow() {
  // A field that is gone from the page has no text to take.
  if (!open || open.field !== document.activeElement) return false;
  const text = textOf(open.field);
  if (text === open.before) return false;
  // Enter also stores a property, while its field keeps the focus.
  return !open.property || text !== String(open.property.value ?? "");
}

function watchTyping(
  creator: () => SurveyCreatorModel | undefined,
  changed: () => void,
) {
  const watching = new AbortController();
  const { signal } = watching;
  const enter = () => {
    open = openField(creator());
    changed();
  };
  const leave = () => {
    open = undefined;
    // The Creator hands the text over a moment later; "Saved" must not show in between.
    setTimeout(changed);
  };
  // On the window, so the Creator has handled the event first: it rewrites a formatted title on focus.
  window.addEventListener("focusin", enter, { signal });
  window.addEventListener("focusout", leave, { signal });
  for (const event of ["input", "keyup"])
    window.addEventListener(event, changed, { signal });
  return () => watching.abort();
}

const never = () => false;

/**
 * Whether the field in use holds text that the Creator has not stored yet. Renders again only when
 * that changes, not with each key; `isTypingNow` answers without waiting for a render.
 */
export function useTypedText(creator: () => SurveyCreatorModel | undefined) {
  const watch = useCallback(
    (changed: () => void) => watchTyping(creator, changed),
    [creator],
  );
  const isTyping = useSyncExternalStore(watch, isTypingNow, never);
  return { isTyping, isTypingNow };
}
