import { Result, type Error as ActionError } from "@/lib/result";
import type { FormCheckFinding, FormPublication, StartPublicationRequest } from "@/lib/endatix-api/forms/types";
import { readPublication, startPublication } from "./publication.action";
import { isFormPublication, matchesAdmission, uncertainPublicationMessage } from "./publication-receipt";

export interface CreatedDraft {
  id: string;
  observation: { version: string; scope: string };
}

export type CreatedForm = (CreatedDraft & { review: boolean }) | { id: string; notice?: string; unlinkedThread?: string };
export type FirstPublication =
  | { kind: "watch"; operationId: string }
  | { kind: "review"; message: string; findings: FormCheckFinding[] }
  | { kind: "live" | "retained" | "uncertain"; message: string };

async function reconcile(created: CreatedDraft): Promise<FirstPublication> {
  return { kind: "uncertain", message: await uncertainPublicationMessage(created.id, created.observation.scope) };
}

function startFailure(error: ActionError): FirstPublication | undefined {
  if (error.statusCode === 409 && error.existingId) return { kind: "watch", operationId: error.existingId };
  if (error.statusCode === 412) return { kind: "retained", message: "The draft changed. Its newer edits were not submitted." };
  if (error.statusCode === 404 || error.errorCode === "editor_mode_changed")
    return { kind: "retained", message: "Form created. Publishing is unavailable." };
  if (error.statusCode === 403 || error.statusCode === 401)
    return { kind: "retained", message: `Form created. ${error.message}` };
}

export async function startFirstPublication(created: CreatedDraft, request: StartPublicationRequest = {
  partials: { policy: "keep_all" }, acknowledgedFindings: [],
}): Promise<FirstPublication> {
  try {
    const { result, stale } = await startPublication(created.id, created.observation, request);
    if (stale) return { kind: "retained", message: "The draft changed. Its newer edits were not submitted." };
    if (Result.isError(result)) return startFailure(result) ?? reconcile(created);
    if (matchesAdmission(result.value, created.id, created.observation))
      return { kind: "watch", operationId: result.value.id };
  } catch {
    // A lost admission response can follow a successful commit. Only read from here.
  }
  return reconcile(created);
}

function refusal(view: FormPublication): FirstPublication {
  const findings = view.findings?.findings ?? [];
  const blocker = findings.find(finding => finding.blocking);
  if (blocker) return { kind: "retained", message: `Publication blocked: ${blocker.message}` };
  if (view.findings?.draftVersion === view.draftVersion && findings.some(finding => finding.requiresAck))
    return { kind: "review", message: "Publication needs your acknowledgement.", findings };
  return { kind: "retained", message: view.failureReason ?? "Publication was refused. Your draft was kept." };
}

export async function readFirstPublication(created: CreatedDraft, operationId: string): Promise<FirstPublication> {
  const result = await readPublication(created.id, operationId, created.observation.scope).catch(() => undefined);
  if (!result || Result.isError(result)) return reconcile(created);
  const view = result.value;
  if (!isFormPublication(view, created.id) || view.draftVersion !== created.observation.version || view.id !== operationId)
    return reconcile(created);
  if (view.status === "refused") return refusal(view);
  if (view.status === "failed" || view.status === "completed") return finished(created, view);
  if (["queued","checking","committing","published","rolling_out"].includes(view.status)) return { kind: "watch", operationId };
  return reconcile(created);
}

function finished(created: CreatedDraft, view: FormPublication): FirstPublication | Promise<FirstPublication> {
  if (view.status === "failed" && !view.committedAt && !view.outcome)
    return { kind: "retained", message: view.failureReason ?? "Publication failed before commit. Your draft was kept." };
  if (!view.definitionId || !view.definitionNumber || !view.outcome) return reconcile(created);
  const failure = view.status === "failed" ? ` Processing failed: ${view.failureReason ?? "check the publication status"}.` : "";
  return { kind: "live", message: `v${view.definitionNumber} was published.${failure}` };
}
