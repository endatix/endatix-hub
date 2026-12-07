import { FunctionOperand } from "survey-core";

type HasFunction = (this: FunctionOperand, noParamsOnly?: boolean) => boolean;

interface PatchablePrototype {
  hasFunction?: HasFunction;
  __endatixAlwaysRerunNames?: Set<string>;
}

/**
 * Makes SurveyJS rerun every expression that calls `functionName` on each
 * value change, the way it already reruns a call whose arguments are all
 * constants. Returns false, and changes nothing, when survey-core no longer
 * has the method this relies on; the behaviour tests fail on that upgrade.
 *
 * SurveyJS skips an expression on a value change unless a variable it names
 * changed (`canSkipExpressionByKeys`). It only ignores that skip when
 * `hasFunction(true)` reports a call with no variable arguments. A function
 * that reads questions it is not given, such as anyAnsweredByPrefix({prefix}),
 * would go stale. `resultDependsOn` in the function registration does not
 * reach that skip check, and an `onExpressionRunning` handler turns the skip
 * off for every expression in the survey, so this answers `hasFunction(true)`
 * for the named functions only.
 *
 * Each marked call reruns once per value change; other expressions keep
 * their dependency tracking. Triggers, `setValueIf` and `resetValueIf` read
 * the same answer, so they also run on every change, as they do for a quoted
 * prefix. survey-core keeps the answer per parsed expression, so mark a
 * function before any survey is created. The names live on the prototype, so
 * a module reloaded in development keeps the patch it installed.
 */
export function alwaysRerunFunction(
  functionName: string,
  prototype: PatchablePrototype = FunctionOperand.prototype as PatchablePrototype,
): boolean {
  if (!prototype.__endatixAlwaysRerunNames) {
    if (typeof prototype.hasFunction !== "function") {
      return false;
    }
    installHasFunction(prototype, prototype.hasFunction);
  }

  prototype.__endatixAlwaysRerunNames?.add(functionName);
  return true;
}

function installHasFunction(
  prototype: PatchablePrototype,
  originalHasFunction: HasFunction,
): void {
  const names = new Set<string>();
  prototype.hasFunction = function hasFunctionOrAlwaysRerun(
    this: FunctionOperand,
    noParamsOnly?: boolean,
  ): boolean {
    if (noParamsOnly === true && names.has(this.functionName)) {
      return true;
    }
    return originalHasFunction.call(this, noParamsOnly);
  };
  prototype.__endatixAlwaysRerunNames = names;
}
