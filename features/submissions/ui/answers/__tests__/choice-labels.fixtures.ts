import { Model } from "survey-core";

/** The label from endatix/endatix-hub#544: bold, colour and italic in a paragraph. */
export const ISSUE_LABEL =
  '<p><strong style="color: rgb(255, 0, 0);"><em>Donde</em></strong><strong><em> esta la cucaracha</em></strong></p>';

/** A 1x1 PNG embedded in the label, as the image settings dialog writes it. */
export const EMBEDDED_IMAGE_LABEL =
  '<img width="250" alt="Embedded logo" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==">';

/** An image Hub never loads (plain http): the label shows nothing but the image. */
export const DROPPED_IMAGE_LABEL = '<img src="http://cdn.example.com/a.png">';

export function questionIn(element: Record<string, unknown>, value: unknown) {
  const model = new Model({ elements: [{ name: "q", ...element }] });
  model.data = { q: value };
  return model.getQuestionByName("q");
}
