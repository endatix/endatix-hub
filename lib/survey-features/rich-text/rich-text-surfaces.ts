/** Where a survey shows authored rich text: string viewers, HTML questions, and the raw-HTML completed, completed-before and loading pages. */
export const RICH_TEXT_DISPLAY_SELECTOR = [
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
