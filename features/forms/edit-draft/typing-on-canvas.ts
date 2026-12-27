import { useCallback, useSyncExternalStore } from "react";
import type { SurveyModel } from "survey-core";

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

/** What each field in use held when it got focus. */
const untouched = new WeakMap<Element, string>();

function textOf(field: Element) {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
    return field.value;
  // Only `innerText` has the line breaks; jsdom does not know it. An emptied field keeps one break.
  const text = (field as HTMLElement).innerText ?? field.textContent;
  return text === "\n" ? "" : text;
}

/** Whether a side panel field holds text that the Creator stores only when it loses focus, such as a name. */
function isHeldByPanel(field: Element, panel: SurveyModel | undefined) {
  const property = panel
    ?.getAllQuestions()
    .find(({ inputId }) => inputId === field.id);
  // A search box or an answer in Preview is no property, and is never stored.
  if (!property || !["text", "comment"].includes(property.getType()))
    return false;
  // Most properties store each key.
  if (property.isInputTextUpdate) return false;
  return textOf(field) !== String(property.value ?? "");
}

function hasTypedText(panel: () => SurveyModel | undefined) {
  const field = fieldInUse();
  const before = field && untouched.get(field);
  if (before === undefined || textOf(field!) === before) return false;
  return field!.matches(TITLE_FIELD) || isHeldByPanel(field!, panel());
}

function watchTyping(changed: () => void) {
  const watching = new AbortController();
  const { signal } = watching;
  const enter = () => {
    const field = fieldInUse();
    // The Creator returns to a field whose text it refuses: that text is still not stored.
    if (field && !untouched.has(field)) untouched.set(field, textOf(field));
    changed();
  };
  const leave = ({ target }: FocusEvent) => {
    // The field stays the active one when the whole window loses focus, though its text is stored then.
    const isReturnedTo = target === fieldInUse() && document.hasFocus();
    if (!isReturnedTo) untouched.delete(target as Element);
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
export function useTypedText(panel: () => SurveyModel | undefined) {
  const isTypingNow = useCallback(() => hasTypedText(panel), [panel]);
  const isTyping = useSyncExternalStore(watchTyping, isTypingNow, never);
  return { isTyping, isTypingNow };
}
