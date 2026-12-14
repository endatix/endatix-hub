/**
 * Survey definition properties that hold answers, expression targets or a remote choice catalog
 * rather than text the author wrote.
 */
export const SURVEY_VALUE_PROPERTY_NAMES: ReadonlySet<string> = new Set([
  "value",
  "defaultValue",
  "correctAnswer",
  "defaultRowValue",
  "defaultPanelValue",
  "valueTrue",
  "valueFalse",
  "setValue",
  "choicesByUrl",
]);
