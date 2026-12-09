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
  previousSchema,
  recordPrepareFailure,
  type FailedRows,
  type PrepareStep,
} from "./prepare-failure.server";
import {
  followRebuild,
  rebuildFailure,
  REBUILD_IN_PROGRESS,
} from "./follow-rebuild.server";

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

const joinedOrdinaryRebuild = {
  kind: Kind.Error,
  errorType: ErrorType.Error,
  statusCode: 409,
  message:
    "Another rebuild was already running, so the full recompile did not start. Run the full recompile again.",
} as const;

type Started = {
  failure: PrepareReportingExportResult | null;
  joined: boolean;
};

/** The failure that kept the rebuild from starting, or none once it runs; `joined` when it is one another tab started. */
async function startRebuild(
  api: EndatixApi,
  formId: string,
  fullRecompile: boolean,
): Promise<Started> {
  const started = await api.reporting.startRebuild(formId, {
    replace: fullRecompile,
  });
  const startResult = toResult(started, {
    fallbackMessage: "Failed to start the reporting rebuild.",
  });
  // Another tab or user is already rebuilding this form: follow theirs.
  const joined =
    !started.success && started.error.errorCode === REBUILD_IN_PROGRESS;
  if (!Result.isError(startResult) || joined) return { failure: null, joined };
  // The start compiles the active definition itself, so a refused one is a compile failure.
  const retained = previousSchema(started);
  const failure = {
    ...recordPrepareFailure(
      formId,
      fullRecompile || retained ? "compile" : "backfill",
      startResult,
    ),
    previousSchema: retained,
  };
  return { failure, joined: false };
}

/** Starts a server-kept reporting rebuild and follows it to its end; a full recompile (replace) needs `forms.edit`. */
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

  const { failure: notStarted, joined } = await startRebuild(
    api,
    formId,
    fullRecompile,
  );
  if (notStarted) return notStarted;

  const finished = await followRebuild(api, formId);
  if (Result.isError(finished)) {
    return recordPrepareFailure(formId, "backfill", finished);
  }
  // A Full recompile that joined someone's ordinary rebuild has not replaced anything.
  if (fullRecompile && joined && finished.value.mode?.replace !== true)
    return recordPrepareFailure(formId, "compile", joinedOrdinaryRebuild);
  const failure = rebuildFailure(finished.value);
  if (failure) return recordPrepareFailure(formId, "backfill", failure);

  const { processed, skipped, failed } = finished.value.progress;
  return Result.success({ processed, skipped, failed });
}
