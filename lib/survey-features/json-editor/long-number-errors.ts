import type { JsonEditorBaseModel } from "survey-creator-core";
import {
  changedNumberMessage,
  findChangedNumbers,
  quoteNumber,
  type ChangedNumber,
} from "./changed-numbers";

export const PUT_IN_QUOTES = "Put in quotes";
/** Creator's error list overflows the stack on hundreds of thousands; fixing these lists the next. */
const MAX_LISTED = 100;

/** One entry of the JSON tab's error list, as Creator's own errors are. */
type TextError = {
  at: number;
  rowAt: number;
  columnAt: number;
  text: string;
  isBlocking: boolean;
  isFixable: boolean;
  fixError(text: string): string;
};

/** The members of Creator's JSON editor model that are private in its typings. */
type EditorInternals = {
  createTextWorker(): {
    errors: TextError[];
    isJsonCorrect: boolean;
  };
  createErrorItemActions(
    error: TextError,
    copyText: string,
  ): {
    actions: {
      id: string;
      title?: string;
      showTitle?: boolean;
      iconName?: string;
    }[];
  };
};

const LONG_NUMBER_ERRORS = new WeakSet<object>();
const CHECKED = new WeakSet<object>();

function errorOf(found: ChangedNumber): TextError {
  const error = {
    at: found.at,
    rowAt: found.row,
    columnAt: found.column,
    text: changedNumberMessage(found),
    isBlocking: true,
    isFixable: true,
    fixError: (text: string) => quoteNumber(text, found),
  };
  LONG_NUMBER_ERRORS.add(error);
  return error;
}

/** The text's worker answers the error list, the tab switch and the save alike. */
function addNumberErrors(own: EditorInternals, base: EditorInternals) {
  own.createTextWorker = function createTextWorker() {
    const worker = base.createTextWorker.call(this);
    if (worker.isJsonCorrect && !CHECKED.has(worker)) {
      const { text } = this as unknown as JsonEditorBaseModel;
      const found = findChangedNumbers(text).slice(0, MAX_LISTED);
      worker.errors.unshift(...found.map((number) => errorOf(number)));
      // Marked last, so a check that failed runs again instead of passing the text.
      CHECKED.add(worker);
    }
    return worker;
  };
}

function titleQuoteButton(own: EditorInternals, base: EditorInternals) {
  own.createErrorItemActions = function createErrorItemActions(
    error,
    copyText,
  ) {
    const bar = base.createErrorItemActions.call(this, error, copyText);
    const fix = bar.actions.find((action) => action.id === "fix");
    if (fix && LONG_NUMBER_ERRORS.has(error)) {
      Object.assign(fix, {
        title: PUT_IN_QUOTES,
        showTitle: true,
        iconName: undefined,
      });
    }
    return bar;
  };
}

/** Makes the JSON tab refuse a number it would save differently, with a button that quotes it. */
export function refuseLongNumbers(
  modelClass: abstract new (...args: never[]) => JsonEditorBaseModel,
) {
  const own = modelClass.prototype as unknown as EditorInternals;
  const base = Object.getPrototypeOf(own) as EditorInternals;
  addNumberErrors(own, base);
  titleQuoteButton(own, base);
}

/** Whether the tab's text parses; a long number in text that does not is the lesser problem. */
export function readsAsJson(model: JsonEditorBaseModel): boolean {
  return (model as unknown as EditorInternals).createTextWorker().isJsonCorrect;
}
