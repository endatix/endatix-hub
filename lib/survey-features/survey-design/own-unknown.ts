import { Serializer } from "survey-core";

type Item = Record<string, unknown>;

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
