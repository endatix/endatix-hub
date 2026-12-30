import { Serializer, SurveyModel, type JsonError } from "survey-core";

interface LeftOutError {
  type: string;
  baseClassName?: string;
  jsonObj?: { type?: string };
}

/**
 * The types of the elements SurveyJS leaves out of this survey because they are not registered,
 * such as a custom question whose definition did not load. A save from that canvas would delete them.
 */
export function missingQuestionTypes(json: object): string[] {
  const model = new SurveyModel();
  model.fromJSON(structuredClone(json));
  // An unknown validator or trigger is left out too, but the question stays on the canvas.
  const types = ((model.jsonErrors ?? []) as (JsonError & LeftOutError)[])
    .filter(
      (error) =>
        error.type === "incorrecttypeproperty" &&
        error.baseClassName === "question",
    )
    .map((error) => error.jsonObj?.type)
    .filter((type): type is string => !!type && !Serializer.findClass(type));
  return [...new Set(types)];
}
