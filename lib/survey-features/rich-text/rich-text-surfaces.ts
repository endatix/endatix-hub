/** Marks Hub's own `RichText` output (Submission Details) as a rich-text display surface. */
export const RICH_TEXT_DISPLAY_ATTRIBUTE = "data-rich-text";

/** Where authored rich text shows: survey string viewers, HTML questions, the raw-HTML completed, completed-before and loading pages, and Hub's `RichText`. */
export const RICH_TEXT_DISPLAY_SELECTOR = [
  `[${RICH_TEXT_DISPLAY_ATTRIBUTE}]`,
  ".sv-string-viewer",
  ".sv-string-editor--html",
  ".sd-html",
  ".sd-completedpage",
  ".sd-completed-before-page",
  ".sd-body--loading",
].join(", ");

/** Where rich text is being edited: the rich-text field editor, or an inline string editor that has focus. */
export const RICH_TEXT_EDITING_SELECTOR =
  ".tiptap, [contenteditable=true]:focus";
