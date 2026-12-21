import type { SurveyCreatorModel } from "survey-creator-core";
import {
  JournalOp,
  type IJournalArrayChangedPayload,
  type IJournalRecord,
} from "survey-creator-core/collaboration";

/** Runs around Creator's notification of one undo step; `isUndo` is true when it is undone. */
export type OnUndoStep = (isUndo: boolean, notify: () => void) => void;

type UndoRedoController = SurveyCreatorModel["undoRedoController"];

/**
 * Replaces `owner[key]` with a wrapper. Unwatching makes the wrapper pass through, and puts
 * the original back only while the wrapper is still installed, so another wrapper survives.
 */
function wrap<Owner, Key extends keyof Owner>(
  owner: Owner,
  key: Key,
  wrapper: (original: Owner[Key], watching: () => boolean) => Owner[Key],
) {
  const original = owner[key];
  let watching = true;
  const installed = wrapper(original, () => watching);
  owner[key] = installed;
  return () => {
    watching = false;
    if (owner[key] === installed) owner[key] = original;
  };
}

function watchManager(controller: UndoRedoController, onStep: OnUndoStep) {
  return wrap(
    controller.undoRedoManager,
    "changesFinishedCallback",
    (notify, watching) => (actions, isUndo) => {
      const run = () => notify(actions, isUndo);
      if (watching()) onStep(isUndo, run);
      else run();
    },
  );
}

/**
 * Creator notifies an undo step's actions last to first, on undo, redo and when the step
 * ends. The undo manager is replaced on every survey load, so the watch follows it.
 */
export function watchUndoSteps(
  creator: SurveyCreatorModel,
  onStep: OnUndoStep,
) {
  const controller = creator.undoRedoController;
  let unwatchManager = watchManager(controller, onStep);
  const unwatchReload = wrap(
    controller,
    "updateSurvey",
    (updateSurvey, watching) => () => {
      updateSurvey.call(controller);
      if (watching()) unwatchManager = watchManager(controller, onStep);
    },
  );
  return () => {
    unwatchReload();
    unwatchManager();
  };
}

/** Where a record that inserts one item puts it: its array and the item's final index. */
function insertion(record: IJournalRecord) {
  if (record.op !== JournalOp.ArrayChanged) return undefined;
  const { target, added, removed } =
    record.payload as IJournalArrayChangedPayload;
  return removed.length === 0 && added.length === 1
    ? { target, index: added[0].index }
    : undefined;
}

/** Gives the inserts into each array their slots in ascending final index, in place. */
function sortInserts(ordered: IJournalRecord[]) {
  const insertsByArray = new Map<string, { slot: number; index: number }[]>();
  ordered.forEach((record, slot) => {
    const inserted = insertion(record);
    if (!inserted) return;
    const inserts = insertsByArray.get(inserted.target) ?? [];
    insertsByArray.set(inserted.target, [
      ...inserts,
      { slot, index: inserted.index },
    ]);
  });
  for (const inserts of insertsByArray.values()) {
    const byIndex = inserts
      .map(({ slot, index }) => ({ record: ordered[slot], index }))
      .sort((a, b) => a.index - b.index);
    inserts.forEach(({ slot }, at) => (ordered[slot] = byIndex[at].record));
  }
}

/**
 * Puts one undo step's records in the order its actions ran. Each insert holds the item's
 * final index, so inserts into one array take their slots in ascending index. A step with
 * any other array change keeps Creator's order: its final indexes assume the removals ran.
 */
export function inActionOrder(
  records: readonly IJournalRecord[],
  isUndo: boolean,
) {
  const reorderable = records.every(
    (record) =>
      record.op === JournalOp.PropertyChanged ||
      insertion(record) !== undefined,
  );
  if (!reorderable) return [...records];
  const ordered = isUndo ? [...records] : [...records].reverse();
  sortInserts(ordered);
  return ordered;
}
