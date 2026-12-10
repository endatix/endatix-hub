import { REBUILD_RUNNING_MESSAGE } from "../export-error-message";
import { Result } from "@/lib/result";
import type { ApiResult } from "@/lib/endatix-api/shared/api-result";
import type {
  FormSchemaLocalesResponse,
  RebuildReadiness,
} from "@/lib/endatix-api/reporting/types";

/** The error code of a readiness answer that blocks export because of the form's rebuild state, not because the read failed. */
export const REBUILD_BLOCKED = "reporting_rebuild_not_complete";

/** Why the form's reporting rows are not whole, from the server's rebuild state; null when they are. */
export function rebuildBlock(rebuild: RebuildReadiness | undefined) {
  if (!rebuild || rebuild.state === "complete") return null;
  if (rebuild.state === "running") return REBUILD_RUNNING_MESSAGE;
  const reference = rebuild.traceId
    ? ` Support reference: ${rebuild.traceId}.`
    : "";
  const missing = rebuild.failed === 1 ? "submission is" : "submissions are";
  const failed = rebuild.failed ? ` ${rebuild.failed} ${missing} missing.` : "";
  return `The last reporting rebuild of this form did not finish.${failed} Rebuild again before exporting.${reference}`;
}

/** The locales, unless the server says the form's rows are not whole: then that reason as an error. */
export function blockedByRebuild(
  response: ApiResult<FormSchemaLocalesResponse>,
  locales: Result<string[]>,
) {
  const blocked = response.success ? rebuildBlock(response.data.rebuild) : null;
  return blocked
    ? Result.error<string[]>(blocked, undefined, REBUILD_BLOCKED)
    : locales;
}
