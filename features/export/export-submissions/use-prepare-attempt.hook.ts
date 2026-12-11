import { useState } from "react";
import { ErrorType, Kind, Result } from "@/lib/result";
import {
  prepareReportingExportAction,
  type PrepareReportingExportResult,
} from "../prepare-reporting-export";

export type PrepareFailure = Exclude<
  PrepareReportingExportResult,
  { value: unknown }
>;

/** A thrown action leaves the outcome unknown, never Ready. */
export const unconfirmed: PrepareFailure = {
  kind: Kind.Error,
  errorType: ErrorType.Error,
  message:
    "Preparation could not be confirmed. Prepare again before exporting.",
};

const runPrepare = (
  formId: string,
  options: { fullRecompile: boolean; allScopes: boolean },
) => prepareReportingExportAction(formId, options).catch(() => unconfirmed);

/**
 * One prepare request and the failure it left. Whether the form's rows are whole is the
 * server's rebuild state, read with the export readiness, not anything kept in this tab.
 */
export function usePrepareAttempt(formId: string) {
  const [failure, setFailure] = useState<PrepareFailure | null>(null);
  async function prepare(fullRecompile: boolean, allScopes = false) {
    const result = await runPrepare(formId, { fullRecompile, allScopes });
    setFailure(Result.isError(result) ? result : null);
    return result;
  }
  // A refusal changed nothing; once the reader leaves it, it must not describe a later error.
  const forgetRefusal = () =>
    setFailure((current) => (current?.step === "refused" ? null : current));
  const clearFailure = () => setFailure(null);
  const requiresRepair = () => failure !== null && failure.step !== "refused";
  return { failure, prepare, forgetRefusal, clearFailure, requiresRepair };
}
