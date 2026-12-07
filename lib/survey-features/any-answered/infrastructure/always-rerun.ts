import { FunctionOperand } from "survey-core";

type HasFunction = (this: FunctionOperand, noParamsOnly?: boolean) => boolean;

interface PatchablePrototype {
  hasFunction?: HasFunction;
  __endatixAlwaysRerunInstalled?: boolean;
}

const alwaysRerunNames = new Set<string>();

/**
 * Makes SurveyJS rerun every expression that calls `functionName` on each
 * value change, the way it already reruns a call whose arguments are all
 * constants.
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
 * their dependency tracking.
 */
export function alwaysRerunFunction(
  functionName: string,
  prototype: PatchablePrototype = FunctionOperand.prototype as PatchablePrototype,
): void {
  const originalHasFunction = prototype.hasFunction;

  if (typeof originalHasFunction !== "function") {
    throw new TypeError(
      "[any-answered] FunctionOperand.prototype.hasFunction is missing - survey-core changed how it skips expressions. " +
        "anyAnsweredByPrefix with a variable prefix would go stale; update lib/survey-features/any-answered before upgrading.",
    );
  }

  alwaysRerunNames.add(functionName);
  if (!prototype.__endatixAlwaysRerunInstalled) {
    installHasFunction(prototype, originalHasFunction);
  }
}

function installHasFunction(
  prototype: PatchablePrototype,
  originalHasFunction: HasFunction,
): void {
  prototype.hasFunction = function hasFunctionOrAlwaysRerun(
    this: FunctionOperand,
    noParamsOnly?: boolean,
  ): boolean {
    if (noParamsOnly === true && alwaysRerunNames.has(this.functionName)) {
      return true;
    }
    return originalHasFunction.call(this, noParamsOnly);
  };
  prototype.__endatixAlwaysRerunInstalled = true;
}
