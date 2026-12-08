import { DATA_LIST_PROPERTY_NAME } from "../../../constants";

/** The data-list id bound to question `q<index + 1>` in {@link missingDataListsForm}. None exist. */
export function missingDataListId(index: number): string {
  return `9${String(index).padStart(17, "0")}`;
}

/**
 * A synthetic form like the one in endatix-hub#1649: `count` dropdowns, each bound to a different
 * data list that doesn't exist, an `es` locale, and one free-text question of the form's own.
 */
export function missingDataListsForm(count: number) {
  const bound = Array.from({ length: count }, (_, index) => ({
    type: "dropdown",
    name: `q${index + 1}`,
    title: { default: `Question ${index + 1}`, es: `Pregunta ${index + 1}` },
    [DATA_LIST_PROPERTY_NAME]: missingDataListId(index),
  }));

  return {
    pages: [
      {
        name: "page1",
        elements: [
          ...bound,
          {
            type: "text",
            name: "comment",
            title: { default: "Comment", es: "Comentario" },
          },
        ],
      },
    ],
  };
}
