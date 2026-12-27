const TEXT_FIELD = "input, textarea, [contenteditable='true']";

/**
 * The text field on the canvas that has focus. The Creator takes the text of a title only when the
 * field loses focus, so until then nothing else knows that the author is typing.
 */
export function fieldInUse() {
  const field = document.activeElement;
  const isOnCanvas = field?.closest("#creator") && field.matches(TEXT_FIELD);
  return isOnCanvas ? field : undefined;
}
