"use server";

import { auth } from "@/auth";
import {
  authorization,
  isPermissionDenied,
  Permissions,
} from "@/features/auth/authorization";
import { reportingExportFlag } from "@/lib/feature-flags/flags";
import { EndatixApi } from "@/lib/endatix-api";
import type {
  PrepareReportingExportSummary,
  ReportingRebuildView,
} from "@/lib/endatix-api/reporting/types";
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
  /**
   * Flatten completed and incomplete submissions. A retry after a failure needs it: readiness is kept per scope,
   * so a completed-only rebuild cannot clear a failure the other scope still carries.
   */
  allScopes?: boolean;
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

const joinedNarrowerRebuild = {
  kind: Kind.Error,
  errorType: ErrorType.Error,
  statusCode: 409,
  message:
    "Another rebuild was already running and did not cover what this one needed, so this one did not start. Run it again.",
} as const;

const rebuildAgain = {
  kind: Kind.Error,
  errorType: ErrorType.Error,
  statusCode: 409,
  message: "Another rebuild kept starting and finishing. Try preparing again.",
} as const;

type Started = {
  failure: PrepareReportingExportResult | null;
  joined: boolean;
  /** The rebuild this request started, or joined; unknown when the one in progress had already finished. */
  rebuildId?: string;
};

const idOf = (id: string | number | null | undefined) =>
  id === null || id === undefined || id === "" ? undefined : String(id);

/**
 * Only a client error (4xx) proves nothing ran. A 5xx, a network error or a missing status may follow a replace
 * that already deleted its rows, so it is reported as possibly incomplete.
 */
const startStep = (failure: ResultError) =>
  failure.statusCode !== undefined &&
  failure.statusCode >= 400 &&
  failure.statusCode < 500
    ? "start"
    : "unconfirmed";

/** A Full recompile needs a replace; a retry after an error needs both scopes. An ordinary Prepare takes any rebuild. */
function joinedTooNarrow(
  mode: ReportingRebuildView["mode"],
  { fullRecompile, allScopes }: PrepareReportingExportOptions,
) {
  if (mode?.replace === true) return false;
  const bothScopes =
    mode?.scopes.includes("completed") && mode.scopes.includes("incomplete");
  return fullRecompile === true || (allScopes === true && !bothScopes);
}

/** The failure that kept the rebuild from starting, or none once it runs; `joined` when it is one another tab started. */
async function startRebuild(
  api: EndatixApi,
  formId: string,
  fullRecompile: boolean,
  allScopes: boolean,
  retried = false,
): Promise<Started> {
  // A first prepare flattens completed submissions, as the old backfill did; drafts are refreshed at export.
  const started = await api.reporting.startRebuild(formId, {
    replace: fullRecompile,
    ...(!fullRecompile && !allScopes && { scopes: ["completed"] }),
  });
  if (started.success)
    return {
      failure: null,
      joined: false,
      rebuildId: idOf(started.data.rebuildId),
    };
  // Another tab or user is already rebuilding this form: follow theirs.
  if (started.error.errorCode === REBUILD_IN_PROGRESS) {
    const existing = idOf(started.error.details?.existingId);
    // An empty id means that rebuild ended before it was read: start again once rather than adopt whatever is current.
    if (!existing && !retried)
      return startRebuild(api, formId, fullRecompile, allScopes, true);
    if (!existing)
      return {
        failure: recordPrepareFailure(formId, "start", rebuildAgain),
        joined: false,
      };
    return { failure: null, joined: true, rebuildId: existing };
  }
  const startResult = toResult(started, {
    fallbackMessage: "Failed to start the reporting rebuild.",
  });
  // A published alias that would change meaning keeps the previous schema; any other refusal ran nothing.
  const retained = previousSchema(started);
  const step = retained ? "compile" : startStep(startResult as ResultError);
  const failure = {
    ...recordPrepareFailure(formId, step, startResult as ResultError),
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

  const {
    failure: notStarted,
    joined,
    rebuildId,
  } = await startRebuild(
    api,
    formId,
    fullRecompile,
    options.allScopes === true,
  );
  if (notStarted) return notStarted;

  const finished = await followRebuild(api, formId, rebuildId);
  if (Result.isError(finished)) {
    return recordPrepareFailure(formId, "status", finished);
  }
  // A Full recompile that joined someone's ordinary rebuild has not replaced anything.
  const failure = rebuildFailure(finished.value);
  if (failure) return recordPrepareFailure(formId, "backfill", failure);
  if (joined && joinedTooNarrow(finished.value.mode, options))
    return recordPrepareFailure(formId, "start", joinedNarrowerRebuild);

  const { processed, skipped, failed } = finished.value.progress;
  return Result.success({ processed, skipped, failed });
}
