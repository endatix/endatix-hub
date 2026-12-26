import { Serializer, SurveyModel } from "survey-core";

type Item = Record<string, unknown>;

/** A definition opened in design mode, which loads no choices from the web. */
export function opened<T>(
  definition: object,
  look: (survey: SurveyModel) => T,
): T {
  const survey = new SurveyModel();
  survey.setDesignMode(true);
  survey.fromJSON(structuredClone(definition));
  const seen = look(survey);
  survey.dispose();
  return seen;
}

/** Whether the definition has a property or an element that SurveyJS does not know, so a canvas is without it. */
export const hasUnknown = (definition: object) =>
  opened(definition, (survey) => !!survey.jsonErrors?.length);

/** Whether SurveyJS knows `key` of this type, also as an old name; it then decided what the canvas shows. */
const knows = (type: string, key: string) =>
  key === "type" || !!Serializer.findProperty(type, key);

/** The canvas's version of a question, with the source's own keys that SurveyJS does not know. */
export function withOwnUnknown(shown: Item, source: unknown): Item {
  if (!source || typeof source !== "object") return shown;
  const { type } = source as Item;
  // Of a type it does not know, SurveyJS knows no key at all.
  if (typeof type !== "string" || !Serializer.findClass(type)) return shown;
  const unknown = Object.entries(source).filter(
    ([key]) => !knows(type, key) && !knows(shown.type as string, key),
  );
  return { ...Object.fromEntries(unknown), ...shown };
}

/** Whether `taken`, saved in place of `source`, is without something SurveyJS does not know, such as a choice's own property. */
export function losesUnknown(taken: Item, source: unknown) {
  if (!source || typeof source !== "object") return false;
  const { type } = source as Item;
  const isCarried = (key: string) =>
    Object.hasOwn(taken, key) && !knows(type as string, key);
  const rest = Object.entries(source).filter(([key]) => !isCarried(key));
  return hasUnknown({ elements: [Object.fromEntries(rest)] });
}
