"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { convertChoicesToDataListAction } from "@/features/data-lists/convert-inline-choices/convert-choices-to-data-list.action";
import { searchDataListNamesForPicker } from "@/features/data-lists/search-data-lists-for-picker";
import { createFormAction } from "@/features/forms/application/actions/create-form.action";
import {
  ConvertibleChoiceQuestionRef,
  findConvertibleChoiceQuestions,
} from "@/lib/survey-features/data-lists/conversion/inline-choice-conversion";
import {
  applyDataListBindingByQuestionName,
  getPlainChoiceValuesForNormalization,
  getQuestionDataListName,
  normalizeChoicesToDataListItems,
} from "@/lib/survey-features/data-lists/utils";
import { Result } from "@/lib/result";
import { formatBytes, formatCount } from "@/lib/utils/formatters";
import { getUtf8ByteLength } from "@/lib/utils/string-utils";
import { sizeChange } from "../definition-size";
import { useCallback, useMemo, useState } from "react";
import { Model } from "survey-core";
import { collectReservedDataListNames } from "../collect-reserved-data-list-names";
import type { FormDiagnosticsPlugin } from "../form-diagnostics-plugin";
import { usePluginValue } from "./use-plugin-value";

const PREVIEW_LIMIT = 12;
const CONCURRENCY = 4;

type Phase = "idle" | "lists" | "form" | "done";

type ConversionOutcome =
  | { ok: true; name: string; dataListId: string }
  | { ok: false; name: string; error: string };

type ConversionPlan = {
  candidate: ConvertibleChoiceQuestionRef;
  listName: string;
};

type ConvertChoicesResult = Awaited<
  ReturnType<typeof convertChoicesToDataListAction>
>;

const DATA_LIST_NAME_ALREADY_EXISTS_ERROR_CODE =
  "data_list_name_already_exists";
const MAX_DUPLICATE_NAME_RETRIES = 3;

function isDuplicateDataListNameError(result: { errorCode?: string }): boolean {
  return result.errorCode === DATA_LIST_NAME_ALREADY_EXISTS_ERROR_CODE;
}

function conversionFailed(
  plan: ConversionPlan,
  error: string,
): ConversionOutcome {
  return {
    ok: false,
    name: plan.candidate.name,
    error,
  };
}

function conversionSucceeded(
  plan: ConversionPlan,
  dataListId: string,
): ConversionOutcome {
  return {
    ok: true,
    name: plan.candidate.name,
    dataListId,
  };
}

function shouldRetryDuplicateName(
  result: ConvertChoicesResult,
  retryCount: number,
): boolean {
  return (
    !Result.isSuccess(result) &&
    isDuplicateDataListNameError(result) &&
    retryCount < MAX_DUPLICATE_NAME_RETRIES
  );
}

function getDuplicateRetryListName(
  currentName: string,
  reserved: Set<string>,
): string {
  return getQuestionDataListName(
    { title: undefined, name: currentName },
    reserved,
  );
}

function buildConversionPlans(
  candidates: ConvertibleChoiceQuestionRef[],
  reserved: Set<string>,
): ConversionPlan[] {
  return candidates.map((candidate) => ({
    candidate,
    listName: getQuestionDataListName(
      { title: candidate.title, name: candidate.name, type: candidate.type },
      reserved,
    ),
  }));
}

function loadChoicesByQuestionName(
  surveyPayload: Record<string, unknown>,
  questionNames: string[],
): Map<string, unknown[] | null> {
  const surveyForModel = structuredClone(surveyPayload);
  const choicesByName = new Map<string, unknown[] | null>();
  const surveyModel = new Model(surveyForModel);

  try {
    for (const name of questionNames) {
      const question = surveyModel.getQuestionByName(name);
      if (!question) {
        choicesByName.set(name, null);
        continue;
      }
      choicesByName.set(name, getPlainChoiceValuesForNormalization(question));
    }
  } finally {
    surveyModel.dispose?.();
  }

  return choicesByName;
}

async function convertChoicesWithDuplicateRetry(
  plan: ConversionPlan,
  plain: unknown[],
  reserved: Set<string>,
): Promise<ConversionOutcome> {
  const normalized = normalizeChoicesToDataListItems(plain);
  if (!normalized.ok) {
    return conversionFailed(plan, normalized.error);
  }

  let targetListName = plan.listName;
  let result = await convertChoicesToDataListAction({
    name: targetListName,
    items: normalized.items,
  });

  for (
    let retryCount = 0;
    shouldRetryDuplicateName(result, retryCount);
    retryCount++
  ) {
    targetListName = getDuplicateRetryListName(targetListName, reserved);
    result = await convertChoicesToDataListAction({
      name: targetListName,
      items: normalized.items,
    });
  }

  if (!Result.isSuccess(result)) {
    return conversionFailed(plan, result.message);
  }

  return conversionSucceeded(plan, result.value.dataList.id);
}

async function convertOnePlan(
  plan: ConversionPlan,
  choicesByName: Map<string, unknown[] | null>,
  reserved: Set<string>,
): Promise<ConversionOutcome> {
  const plain = choicesByName.get(plan.candidate.name);
  if (plain == null) {
    return {
      ok: false,
      name: plan.candidate.name,
      error: "Question not found",
    };
  }

  return convertChoicesWithDuplicateRetry(plan, plain, reserved);
}

function partitionConversionOutcomes(outcomes: ConversionOutcome[]): {
  successes: Array<Extract<ConversionOutcome, { ok: true }>>;
  failures: Array<Extract<ConversionOutcome, { ok: false }>>;
  failed: number;
} {
  const successes = outcomes.filter(
    (outcome): outcome is Extract<ConversionOutcome, { ok: true }> =>
      outcome.ok,
  );
  const failures = outcomes.filter(
    (outcome): outcome is Extract<ConversionOutcome, { ok: false }> =>
      !outcome.ok,
  );

  return {
    successes,
    failures,
    failed: outcomes.length - successes.length,
  };
}

function cloneSurveyWithBindings(
  surveyPayload: Record<string, unknown>,
  successes: Array<Extract<ConversionOutcome, { ok: true }>>,
): Record<string, unknown> {
  const cloned = structuredClone(surveyPayload);

  for (const success of successes) {
    applyDataListBindingByQuestionName(
      cloned,
      success.name,
      success.dataListId,
    );
  }

  return cloned;
}

function getCopiedFormName(formName: string | undefined): string {
  const baseName = formName?.trim().length ? formName : "Form";
  return `${baseName} - Data Lists`;
}

function toErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function getUniqueQuestionNamesFromPlans(plans: ConversionPlan[]): string[] {
  return [...new Set(plans.map((plan) => plan.candidate.name))];
}

async function convertAllPlans(
  plans: ConversionPlan[],
  choicesByName: Map<string, unknown[] | null>,
  reserved: Set<string>,
  onPlanComplete: () => void,
): Promise<ConversionOutcome[]> {
  return mapPool(plans, CONCURRENCY, async (plan) => {
    try {
      return await convertOnePlan(plan, choicesByName, reserved);
    } catch (error) {
      return {
        ok: false as const,
        name: plan.candidate.name,
        error: toErrorMessage(error, "Unexpected error during conversion"),
      };
    } finally {
      onPlanComplete();
    }
  });
}

type CreateCopiedFormInput = {
  surveyPayload: Record<string, unknown>;
  successes: Array<Extract<ConversionOutcome, { ok: true }>>;
  formName: string | undefined;
  isEnabled: boolean;
  folderId: string | undefined;
};

async function createCopiedForm(
  input: CreateCopiedFormInput,
): Promise<{ ok: true; formId: string; change: ReturnType<typeof sizeChange> } | { ok: false; error: string }> {
  const cloned = cloneSurveyWithBindings(input.surveyPayload, input.successes);
  const newFormName = getCopiedFormName(input.formName);

  try {
    const createResult = await createFormAction({
      name: newFormName,
      description: undefined,
      isEnabled: input.isEnabled,
      formDefinitionJsonData: JSON.stringify(cloned),
      folderId: input.folderId,
    });

    if (!Result.isSuccess(createResult)) {
      return {
        ok: false,
        error:
          createResult.message ||
          "Data lists were created but the new form could not be created.",
      };
    }

    return { ok: true, formId: createResult.value, change: sizeChange(getUtf8ByteLength(JSON.stringify(input.surveyPayload)), getUtf8ByteLength(JSON.stringify(cloned))) };
  } catch (error) {
    const message = toErrorMessage(error, "Failed to create the new form.");
    return {
      ok: false,
      error: `${message} Data lists were created; you may attach the definition manually.`,
    };
  }
}

function parseSurveyPayloadSafely(
  surveyText: string,
  creatorJson: unknown,
):
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; error: string } {
  const fromText = (() => {
    if (!surveyText?.trim()) {
      return null;
    }
    // Some imported forms can carry a UTF BOM or replacement chars prefix.
    const sanitized = surveyText
      .replace(/^\uFEFF+/, "")
      .replace(/^\uFFFD+/, "")
      .trim();
    if (!sanitized) {
      return null;
    }
    try {
      const parsed = JSON.parse(sanitized) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
    return null;
  })();

  if (fromText) {
    return { ok: true, payload: fromText };
  }

  if (
    creatorJson &&
    typeof creatorJson === "object" &&
    !Array.isArray(creatorJson)
  ) {
    return {
      ok: true,
      payload: structuredClone(creatorJson as Record<string, unknown>),
    };
  }

  return {
    ok: false,
    error:
      "Could not parse the form JSON. Please re-open the form or switch to JSON mode and save to normalize encoding before converting.",
  };
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  const iterator = Array.from(items.entries())[Symbol.iterator]();

  const runWorker = async () => {
    for (;;) {
      const step = iterator.next();
      if (step.done) {
        break;
      }
      const [index, item] = step.value;
      results[index] = await worker(item, index);
    }
  };

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runWorker(),
  );
  await Promise.all(workers);
  return results;
}

interface ConvertLargeChoiceListsProps {
  model: FormDiagnosticsPlugin;
  onCopy?: (change: ReturnType<typeof sizeChange> | null) => void;
  onThresholdChange?: (minimum:number) => void;
}

export function ConvertLargeChoiceLists({
  model,
  onCopy,
  onThresholdChange,
}: Readonly<ConvertLargeChoiceListsProps>) {
  const [threshold, setThreshold] = useState(10);
  const [phase, setPhase] = useState<Phase>("idle");
  const [phaseLabel, setPhaseLabel] = useState("");
  const [completed, setCompleted] = useState(0);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<{
    succeeded: number;
    failed: number;
  } | null>(null);
  const [lastFailures, setLastFailures] = useState<
    Array<{ name: string; error: string }>
  >([]);
  const [createdFormId, setCreatedFormId] = useState<string | null>(null);

  const formName = usePluginValue(model, "formName", (plugin) => plugin.formName);
  const surveyText = model.creator?.text ?? "";
  const creatorJson = (model.creator as { JSON?: unknown } | undefined)?.JSON;

  const parsedPayload = useMemo(
    () => parseSurveyPayloadSafely(surveyText, creatorJson),
    [surveyText, creatorJson],
  );

  const candidates = useMemo(() => {
    const t = Number.isFinite(threshold) && threshold >= 1 ? threshold : 10;
    if (!parsedPayload.ok) {
      return [];
    }
    const questions = findConvertibleChoiceQuestions(parsedPayload.payload, t);
    return questions;
  }, [parsedPayload, threshold]);

  const totalChoicesToMove = useMemo(
    () => candidates.reduce((acc, c) => acc + c.choiceCount, 0),
    [candidates],
  );

  const candidatePreview = candidates.slice(0, PREVIEW_LIMIT);

  const clearRunResults = useCallback(() => {
    onCopy?.(null);
    setErrorBanner(null);
    setDoneMessage(null);
    setLastSummary(null);
    setLastFailures([]);
    setCreatedFormId(null);
  }, [onCopy]);
  const resetRun = useCallback(() => {
    clearRunResults();
    setPhase("idle");
    setPhaseLabel("");
    setCompleted(0);
  }, [clearRunResults]);

  const markDone = useCallback(() => {
    setPhase("done");
    setPhaseLabel("Done");
  }, []);

  const finishWithError = useCallback(
    (error: string) => {
      markDone();
      setErrorBanner(error);
    },
    [markDone],
  );

  const finishPartialFormFailure = useCallback(
    (error: string, convertedCount: number) => {
      markDone();
      setErrorBanner(error);
      setDoneMessage(
        `Converted ${convertedCount} question(s). You may need to attach the new definition manually.`,
      );
    },
    [markDone],
  );

  const recordConversionOutcomes = useCallback((outcomes: ConversionOutcome[]) => {
    const { successes, failures, failed } =
      partitionConversionOutcomes(outcomes);
    setLastSummary({ succeeded: successes.length, failed });
    setLastFailures(
      failures.map((failure) => ({ name: failure.name, error: failure.error })),
    );
    return { successes, failed, total: outcomes.length };
  }, []);

  const runBulk = useCallback(async () => {
    clearRunResults();

    if (candidates.length === 0) {
      setErrorBanner("Nothing to convert at this threshold.");
      return;
    }

    if (!parsedPayload.ok) {
      finishWithError(parsedPayload.error);
      return;
    }

    const surveyPayload = parsedPayload.payload;
    const reserved = await collectReservedDataListNames({
      knownNames: model.availableDataListNames,
      candidates,
      searchNames: searchDataListNamesForPicker,
    });
    const plans = buildConversionPlans(candidates, reserved);

    let choicesByName: Map<string, unknown[] | null>;
    try {
      choicesByName = loadChoicesByQuestionName(
        surveyPayload,
        getUniqueQuestionNamesFromPlans(plans),
      );
    } catch (error) {
      finishWithError(
        toErrorMessage(error, "Failed to read choices from the survey."),
      );
      return;
    }

    setPhase("lists");
    setPhaseLabel("Creating data lists");
    setCompleted(0);

    const outcomes = await convertAllPlans(
      plans,
      choicesByName,
      reserved,
      () => setCompleted((prev) => prev + 1),
    );
    const { successes, failed, total } = recordConversionOutcomes(outcomes);

    if (successes.length === 0) {
      markDone();
      setDoneMessage(
        `No data lists were created. ${total} candidate(s) failed or were skipped.`,
      );
      return;
    }

    setPhase("form");
    setPhaseLabel("Creating copied form");

    const formResult = await createCopiedForm({
      surveyPayload,
      successes,
      formName: model.formName,
      isEnabled: model.formIsEnabled ?? true,
      folderId: model.folderId ?? undefined,
    });

    if (!formResult.ok) {
      finishPartialFormFailure(formResult.error, successes.length);
      return;
    }

    markDone();
    setDoneMessage(
      `Created "${getCopiedFormName(model.formName)}" with ${successes.length} conversion(s). ${failed} failed or skipped.`,
    );
    setCreatedFormId(formResult.formId);
    onCopy?.(formResult.change);
  }, [
    candidates,
    clearRunResults,
    finishPartialFormFailure,
    finishWithError,
    markDone,
    model.availableDataListNames,
    model.folderId,
    model.formIsEnabled,
    model.formName,
    parsedPayload,
    recordConversionOutcomes,
    onCopy,
  ]);

  const progressPct =
    candidates.length === 0
      ? 0
      : Math.round((completed / candidates.length) * 100);

  return (
    <div className="rounded-lg border bg-card p-4">
      <h4 className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Convert large choice lists
      </h4>
      <p className="mb-4 text-sm text-muted-foreground">
        Convert dropdown and tagbox questions that have at least the threshold
        number of inline choices into data lists. The open form is not modified;
        a new copy is created when at least one conversion succeeds.
      </p>

      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="space-y-2">
          <Label htmlFor="edx-choice-threshold">
            Minimum choices required for conversion
          </Label>
          <Input
            id="edx-choice-threshold"
            type="number"
            min={1}
            value={threshold}
            disabled={phase !== "idle" && phase !== "done"}
            onChange={(e) => {
              const v = Number(e.target.value);
              const minimum = Number.isFinite(v) && v >= 1 ? v : 1;
              setThreshold(minimum);
              onThresholdChange?.(minimum);
            }}
            className="w-28"
          />
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-md border bg-background p-3">
          <div className="text-xs text-muted-foreground">
            Convertible questions
          </div>
          <div className="text-lg font-semibold">{formatCount(candidates.length)}</div>
        </div>
        <div className="rounded-md border bg-background p-3">
          <div className="text-xs text-muted-foreground">Choices to move</div>
          <div className="text-lg font-semibold">{formatCount(totalChoicesToMove)}</div>
        </div>
      </div>

      {candidatePreview.length > 0 ? (
        <div className="mb-4">
          <div className="mb-2 text-xs font-medium text-muted-foreground">
            Preview{" "}
            {candidatePreview.length < candidates.length
              ? `(first ${candidatePreview.length})`
              : ""}
          </div>
          <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-sm">
            {candidatePreview.map((c) => (
              <li key={c.name}>
                <span className="font-medium">{c.name}</span>{" "}
                <span className="text-muted-foreground">
                  ({c.type}, {formatCount(c.choiceCount)} choices · {formatBytes(c.choiceBytes)})
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted-foreground">
          No convertible questions at this threshold.
        </p>
      )}

      {errorBanner ? (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{errorBanner}</AlertDescription>
        </Alert>
      ) : null}

      {doneMessage && phase === "done" ? (
        <Alert className="mb-4">
          <AlertTitle>Finished</AlertTitle>
          <AlertDescription>{doneMessage}</AlertDescription>
        </Alert>
      ) : null}

      {lastSummary && phase === "done" ? (
        <p className="mb-4 text-sm text-muted-foreground">
          Last run: {lastSummary.succeeded} succeeded, {lastSummary.failed}{" "}
          failed or skipped.
        </p>
      ) : null}

      {phase === "done" && lastFailures.length > 0 ? (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>Failed conversions ({lastFailures.length})</AlertTitle>
          <AlertDescription>
            <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-5">
              {lastFailures.map((f) => (
                <li key={`${f.name}:${f.error}`}>
                  <span className="font-medium">{f.name}:</span> {f.error}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {phase === "done" && createdFormId ? (
        <div className="mb-4">
          <Button asChild type="button" variant="outline">
            <a href={`/forms/${createdFormId}/design`}>Open copied form</a>
          </Button>
        </div>
      ) : null}

      {phase === "lists" || phase === "form" ? (
        <div className="mb-4 space-y-2">
          <div className="flex justify-between text-sm">
            <span>{phaseLabel}</span>
            <span>
              {completed} / {candidates.length}
            </span>
          </div>
          <Progress value={progressPct} />
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              type="button"
              disabled={
                candidates.length === 0 ||
                (phase !== "idle" && phase !== "done")
              }
            >
              Convert with confirmation…
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Convert large choice lists</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3 text-left">
                  <p>
                    The current form in the designer will not be edited. Data
                    lists will be created for matching dropdown and tagbox
                    questions (at least {threshold} inline choices each).
                  </p>
                  <p>
                    After processing, a new form named like{" "}
                    <strong>
                      {(formName || "Form") + " - Data Lists"}
                    </strong>{" "}
                    will be created with successful conversions applied. Failed
                    conversions stay as inline choices in that copy.
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
              <AlertDialogAction
                type="button"
                onClick={() => {
                  void runBulk().catch((error: unknown) => {
                    finishWithError(
                      toErrorMessage(error, "Failed to convert choice lists."),
                    );
                  });
                }}
              >
                Start conversion
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {phase === "done" ? (
          <Button type="button" variant="outline" onClick={resetRun}>
            Reset status
          </Button>
        ) : null}
      </div>
    </div>
  );
}
