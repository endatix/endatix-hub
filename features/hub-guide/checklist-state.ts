import type { FirstStep, HubGuide } from "./types";

export const isAllDone = (steps: readonly FirstStep[]) =>
  steps.every(({ done }) => done);

interface ChecklistState {
  /** The steps, while at least one is left to do. */
  toDo: FirstStep[] | null;
  /** The steps, when all are done and the person has not seen that yet. */
  finished: FirstStep[] | null;
}

/** What the record says about the checklist, for someone who has or has not had it on this page. */
export function describeChecklist(
  guide: HubGuide | null,
  wasShown: boolean,
): ChecklistState {
  const steps = guide?.checklist ?? [];
  if (steps.length === 0) return { toDo: null, finished: null };
  if (!isAllDone(steps)) return { toDo: steps, finished: null };
  // Someone new to an organization that did it all has nothing to finish.
  const isNew = guide?.seenEdition === null;
  return { toDo: null, finished: wasShown || !isNew ? steps : null };
}
