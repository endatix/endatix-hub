import type { SurveyCreatorModel } from "survey-creator-core";
import {
  JournalOp,
  type IJournalArrayChangedPayload,
  type IJournalRecord,
} from "survey-creator-core/collaboration";

/** Runs Creator's notification of one undo step; `isUndo` is true when it is undone. */
export type GroupedChange = (isUndo: boolean, notify: () => void) => void;

type UndoRedoController = SurveyCreatorModel["undoRedoController"];

function watchManager(controller: UndoRedoController, onGroup: GroupedChange) {
  const manager = controller.undoRedoManager;
  const notify = manager.changesFinishedCallback;
  manager.changesFinishedCallback = (actions, isUndo) =>
    onGroup(isUndo, () => notify(actions, isUndo));
  return () => {
    manager.changesFinishedCallback = notify;
  };
}

/**
 * Creator notifies an undo step's actions last to first, on undo, redo and when the step
 * ends. The undo manager is replaced on every survey load, so the watch follows it.
 */
export function watchGroupedChanges(
  creator: SurveyCreatorModel,
  onGroup: GroupedChange,
) {
  const controller = creator.undoRedoController;
  let unwatch = watchManager(controller, onGroup);
  const updateSurvey = controller.updateSurvey;
  controller.updateSurvey = () => {
    updateSurvey.call(controller);
    unwatch = watchManager(controller, onGroup);
  };
  return () => {
    controller.updateSurvey = updateSurvey;
    unwatch();
  };
}

/** The final index of a record that inserts one item, else undefined. */
function insertedAt(record: IJournalRecord) {
  if (record.op !== JournalOp.ArrayChanged) return undefined;
  const { added, removed } = record.payload as IJournalArrayChangedPayload;
  return removed.length === 0 && added.length === 1
    ? added[0].index
    : undefined;
}

/**
 * Puts one undo step's records in the order its actions ran. Each insert holds the item's
 * final index, so inserts into one array take their slots in ascending index.
 */
export function inActionOrder(
  records: readonly IJournalRecord[],
  isUndo: boolean,
) {
  const ordered = isUndo ? [...records] : [...records].reverse();
  const slotsByArray = new Map<string, number[]>();
  ordered.forEach((record, slot) => {
    if (insertedAt(record) === undefined) return;
    const { target } = record.payload as IJournalArrayChangedPayload;
    slotsByArray.set(target, [...(slotsByArray.get(target) ?? []), slot]);
  });
  for (const slots of slotsByArray.values()) {
    const inserts = slots
      .map((slot) => ordered[slot])
      .sort((a, b) => insertedAt(a)! - insertedAt(b)!);
    slots.forEach((slot, at) => (ordered[slot] = inserts[at]));
  }
  return ordered;
}
