"use server";

import { auth } from "@/auth";
import {
  authorization,
  isPermissionDenied,
  Permissions,
} from "@/features/auth/authorization";
import { reportingExportFlag } from "@/lib/feature-flags/flags";
import { EndatixApi } from "@/lib/endatix-api";
import type { PrepareReportingExportSummary } from "@/lib/endatix-api/reporting/types";
import {
  Result,
  ErrorType,
  Kind,
  type Error as ResultError,
  type Success,
} from "@/lib/result";
import { toResult } from "@/lib/result/map-api-result-to-result";
import {
  backfillReportingSubmissions,
  type BackfillRunSummary,
} from "../backfill-reporting-submissions.server";
import {
  previousSchema,
  recordPrepareFailure,
  incompleteBackfill,
  type FailedRows,
  type PrepareStep,
} from "./prepare-failure.server";
import { rebuildEveryScope } from "./rebuild-every-scope.server";

export type PrepareReportingExportOptions = {
  fullRecompile?: boolean;
};

export type PrepareReportingExportResult =
  | Success<PrepareReportingExportSummary>
  | (ResultError &
      FailedRows & {
        step?: PrepareStep | "refused";
        previousSchema?: ReturnType<typeof previousSchema>;
      });

type CheckPermission = Awaited<
  ReturnType<typeof authorization>
>["checkPermission"];

function refusedBeforeMutation(message: string) {
  return {
    kind: Kind.Error,
    errorType: ErrorType.Error,
    step: "refused",
    message,
  } as const;
}

/** A full recompile clears flattened data, so the API keeps it behind `forms.edit`. */
async function refuseFullRecompile(
  checkPermission: CheckPermission,
): Promise<PrepareReportingExportResult | null> {
  const canEdit = await checkPermission(Permissions.Forms.Edit);
  if (canEdit.success) {
    return null;
  }

  return refusedBeforeMutation(
    isPermissionDenied(canEdit)
      ? "A full recompile needs permission to edit forms."
      : "Could not check permission to recompile reporting data.",
  );
}

/** An ordinary prepare backfills what is missing; a full recompile force-reprocesses both completion scopes. */
async function backfill(
  api: EndatixApi,
  formId: string,
  fullRecompile: boolean,
): Promise<Result<{ summary: BackfillRunSummary; report?: string }>> {
  if (fullRecompile) return rebuildEveryScope(api, formId);
  const run = await backfillReportingSubmissions(api, formId, { force: false });
  return Result.isError(run) ? run : Result.success({ summary: run.value });
}

/** Compiles the form's export schema and backfills its submissions; a full recompile (replace, then force on completed and incomplete) needs `forms.edit`. */
export async function prepareReportingExportAction(
  formId: string,
  options: PrepareReportingExportOptions = {},
): Promise<PrepareReportingExportResult | never> {
  const session = await auth();
  const { requireHubAccess, checkPermission } = await authorization(session);
  await requireHubAccess();

  const reportingExportEnabled = await reportingExportFlag();
  if (!reportingExportEnabled) {
    return refusedBeforeMutation(
      "Reporting export is not enabled for this environment.",
    );
  }

  const fullRecompile = options.fullRecompile === true;
  const refused = fullRecompile && (await refuseFullRecompile(checkPermission));
  if (refused) {
    return refused;
  }

  const api = new EndatixApi(session?.accessToken);

  const compiled = await api.reporting.compileSchema(formId, {
    replace: fullRecompile,
  });
  const compileResult = toResult(compiled, {
    fallbackMessage: "Failed to compile export schema.",
  });
  if (Result.isError(compileResult)) {
    return {
      ...recordPrepareFailure(formId, "compile", compileResult),
      previousSchema: previousSchema(compiled),
    };
  }

  const run = await backfill(api, formId, fullRecompile);
  if (Result.isError(run)) {
    return recordPrepareFailure(formId, "backfill", run);
  }

  const { summary, report } = run.value;
  const failure = incompleteBackfill(summary, report);
  if (failure) return recordPrepareFailure(formId, "backfill", failure);
  const { batches, processed, skipped, failed } = summary;

  return Result.success({
    formDefinitionId: compileResult.value.formDefinitionId,
    batches,
    processed,
    skipped,
    failed,
  });
}
