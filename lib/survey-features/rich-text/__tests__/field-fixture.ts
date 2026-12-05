import { Editor } from "@tiptap/core";
import type { SurveyModel, TextMarkdownEvent } from "survey-core";
import { registerMarkdownRenderer } from "../markdown-renderer";

export function mountedEditor(index = 0) {
  const element = document.querySelectorAll(".tiptap")[index];
  if (!element || !("editor" in element) || !(element.editor instanceof Editor)) throw new Error("Missing rich-text editor");
  return element.editor;
}

export function paste(editor: Editor, html: string, files: File[]) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { files, getData: (type: string) => type === "text/html" ? html : "" },
  });
  editor.view.dom.dispatchEvent(event);
}

/** What the designer canvas and the runtime survey show for a stored value. */
export function rendered(value: string) {
  const survey = { onTextMarkdown: { add: (handler: (s: SurveyModel, o: TextMarkdownEvent) => void) => { survey.handler = handler; }, remove() {} } } as unknown as SurveyModel & { handler: (s: SurveyModel, o: TextMarkdownEvent) => void };
  registerMarkdownRenderer(survey);
  const options = { text: value, html: "" } as TextMarkdownEvent;
  survey.handler(survey, options);
  return options.html ?? "";
}
