import { REBUILD_RUNNING_MESSAGE } from "../export-error-message";
import type { RebuildReadiness } from "@/lib/endatix-api/reporting/types";

/** Why the form's reporting rows are not whole, from the server's rebuild state; null when they are. */
export function rebuildBlock(rebuild: RebuildReadiness | undefined) {
  if (!rebuild || rebuild.state === "complete") return null;
  if (rebuild.state === "running") return REBUILD_RUNNING_MESSAGE;
  const reference = rebuild.traceId
    ? ` Support reference: ${rebuild.traceId}.`
    : "";
  const failed = rebuild.failed
    ? ` ${rebuild.failed} submissions are missing.`
    : "";
  return `The last reporting rebuild of this form did not finish.${failed} Rebuild again before exporting.${reference}`;
}
