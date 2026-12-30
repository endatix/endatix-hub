import { useState, useSyncExternalStore } from "react";
import { Helpers, type Question } from "survey-core";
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

/** The side panel's and Translations' questions with text in them that SurveyJS can store on leaving. */
const TEXT_PROPERTIES = new Set(["text", "comment", "color", "fileedit"]);

function idsAround(field: Element) {
  const ids = new Set<string>();
  for (let each: Element | null = field; each; each = each.parentElement)
    ids.add(each.id);
  return ids;
}

/**
 * What a side panel field or a translation edits; `undefined` for a search box or an answer in
 * Preview. Listing the nested questions of a table builds its rows, so only the table that holds
 * the field is asked: Translations has one for each question of the form.
 */
function propertyOf(field: Element, creator: SurveyCreatorModel) {
  const ids = idsAround(field);
  // The field of a file has no id of its own.
  const isEdited = (property: Question) =>
    property.inputId === field.id ||
    (property.getType() === "fileedit" && ids.has(property.renderedId));
  for (const survey of editorSurveys(creator)) {
    const holder = survey
      ?.getAllQuestions()
      .find(({ renderedId }) => ids.has(renderedId));
    if (holder)
      return [holder, ...holder.getNestedQuestions()].find((each) =>
        isEdited(each),
      );
  }
  return undefined;
}

/** What the property's field shows for its stored value: nothing for an uploaded file. */
function storedIn(property: Question): unknown {
  return "renderedValue" in property ? property.renderedValue : property.value;
}

/** As SurveyJS compares before it writes a value into its field: it leaves "05" there for a 5. */
const isSameText = (stored: unknown, text: string) =>
  Helpers.isTwoValueEquals(stored, text, false, true, false);

/** The field in use, if the Creator can take its text on leaving, and what it held when it got focus. */
type OpenField = {
  field: Element;
  before: string;
  property?: Question;
  storedBefore?: unknown;
};

function openField(creator: SurveyCreatorModel | undefined) {
  const field = fieldInUse();
  if (!field) return undefined;
  const before = textOf(field);
  if (field.matches(TITLE_FIELD)) return { field, before };
  const property = creator && propertyOf(field, creator);
  return property && TEXT_PROPERTIES.has(property.getType())
    ? { field, before, property, storedBefore: storedIn(property) }
    : undefined;
}

/** Whether the property's field holds text that is not stored. */
function isUnstored(text: string, open: OpenField, property: Question) {
  // Most properties are stored with each key. An expression changes that while it is typed: with
  // each key as long as it has an error, on leaving once it is valid.
  if (property.isInputTextUpdate) return false;
  const stored = storedIn(property);
  const isUntouched = text === open.before && stored === open.storedBefore;
  return !isUntouched && !isSameText(stored, text);
}

/** Follows the field in use, and whether it holds text that the Creator has not stored yet. */
class TypedText {
  private open?: OpenField;

  constructor(private readonly creator: () => SurveyCreatorModel | undefined) {}

  readonly isTypingNow = () => {
    // A field that is gone from the page has no text to take.
    const { open } = this;
    if (open?.field !== document.activeElement) return false;
    const { field, before, property } = open;
    const text = textOf(field);
    return property ? isUnstored(text, open, property) : text !== before;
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

  /** Whether the field followed last still has the focus: not while another window is in front. */
  private isStillOpen() {
    return (
      !!this.open && this.open.field === fieldInUse() && document.hasFocus()
    );
  }

  private enter(changed: () => void) {
    // The Creator returns to a title it refuses: that is still the text the author typed.
    if (!this.isStillOpen()) this.open = openField(this.creator());
    this.afterCreator(changed);
  }

  private leave(changed: () => void) {
    if (!this.isStillOpen()) this.open = undefined;
    this.afterCreator(changed);
  }

  /** The Creator hands over the text of the field just left a moment later; "Saved" must not show in between. */
  private afterCreator(changed: () => void) {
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
