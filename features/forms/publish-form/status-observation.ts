import { sameObservation, type DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormCheckFinding, FormPublicationCheck, VersionedDraftComparison } from "@/lib/endatix-api/forms/types";
import type { ApiResult } from "@/lib/endatix-api/shared/api-result";

export function matchesComparison(head: DraftObservation & {activeNumber?: number | null}, diff: VersionedDraftComparison) {
  return diff.publishedNumber === (head.activeNumber ?? null) && diff.eTag === `"${head.version}"` &&
    sameObservation(head, {version: head.version, baselineToken: diff.baselineToken});
}

export function reviewedDiscard(head: Parameters<typeof matchesComparison>[0], diff?: VersionedDraftComparison) {
  if (!diff?.liveTargetToken?.trim() || !diff.publishedNumber || !matchesComparison(head, diff)) return;
  return {liveTarget: {publishedNumber: diff.publishedNumber, liveTargetToken: diff.liveTargetToken}, count: diff.changes.length};
}

export function exportFindingStatus(findings: FormCheckFinding[]): "Checked" | "Needs review" | "Could not complete check" {
  if (findings.some(f => f.code === "export/check-incomplete")) return "Could not complete check";
  if (findings.some(f => f.code.startsWith("export/") && (f.blocking || f.requiresAck))) return "Needs review";
  return "Checked";
}

export function observedExportStatus(result: ApiResult<FormPublicationCheck> | undefined, observed: DraftObservation, formId: string) {
  if (!result || (!result.success && result.error.details?.statusCode === 404)) return "Pending";
  if (!result.success) return "Unavailable";
  return checkedStatus(result.data, observed, formId);
}

function checkedStatus(check: FormPublicationCheck, observed: DraftObservation, formId: string) {
  if (check.mode !== "check" || check.formId !== formId ||
    !sameObservation(observed, {version: check.draftVersion, baselineToken: check.baselineToken})) return "Pending";
  if (check.status === "queued" || check.status === "checking") return "Checking…";
  if (check.status === "failed" || !check.findings) return "Could not complete check";
  return exportFindingStatus(check.findings.findings);
}
