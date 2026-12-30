import type { FirstStep, HubGuide } from "./types";

const isAllDone = (steps: readonly FirstStep[]) =>
  steps.every(({ done }) => done);

interface ChecklistState {
  /** The steps, while at least one is left to do. */
  toDo: FirstStep[] | null;
  /** The steps, when all are done and the person has not seen that yet. */
  finished: FirstStep[] | null;
  /** A new person whose first look finds nothing left to do, or nothing they may do. */
  isNeverNeeded: boolean;
}

/** What the record says about the checklist, for someone who has or has not had it on this page. */
export function describeChecklist(
  guide: HubGuide | null,
  wasShown: boolean,
): ChecklistState {
  const steps = guide?.checklist;
  if (!steps) return { toDo: null, finished: null, isNeverNeeded: false };
  if (!isAllDone(steps))
    return { toDo: steps, finished: null, isNeverNeeded: false };
  const isNeverNeeded = guide.seenEdition === null && !wasShown;
  const hasFinished = steps.length > 0 && !isNeverNeeded;
  return { toDo: null, finished: hasFinished ? steps : null, isNeverNeeded };
}
