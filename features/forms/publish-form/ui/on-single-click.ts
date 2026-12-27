import type { MouseEvent } from "react";

/** Steps have buttons in the same place: the second click of a double click must not press the next one. */
export const onSingleClick =
  (act: () => void) =>
  ({ detail }: MouseEvent) => {
    if (detail < 2) act();
  };
