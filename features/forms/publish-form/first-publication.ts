import { Result, type Error as ActionError } from "@/lib/result";
import type { FormCheckFinding, FormPublication, StartPublicationRequest } from "@/lib/endatix-api/forms/types";
import { readPublication, startPublication } from "./publication.action";
import { commitIdentity, matchesAdmission, retainsCommitReceipt, uncertainPublicationMessage } from "./publication-receipt";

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

export type FirstCommitPin = { current:string|null };

function receiptKey(created:CreatedDraft,operationId:string) {
  return JSON.stringify(["first-publication",created.observation.scope,created.id,created.observation.version,operationId]);
}

function seedMountedPin(created:CreatedDraft,operationId:string,pin?:FirstCommitPin) {
  if (pin && pin.current===null) {
    try {pin.current=sessionStorage.getItem(receiptKey(created,operationId));}
    catch {return false;}
  }
  return true;
}

function consistentReceipt(created:CreatedDraft, view:FormPublication, pin?:FirstCommitPin) {
  if (!matchesAdmission(view,created.id,created.observation) || !retainsCommitReceipt(pin?.current ?? null,view)) return false;
  const key = receiptKey(created,view.id);
  try {
    const prior = sessionStorage.getItem(key);
    if (!retainsCommitReceipt(prior,view)) return false;
    const identity = commitIdentity(view);
    if (identity === null) return true;
    if (pin) pin.current=identity;
    if (prior === null) sessionStorage.setItem(key,identity);
    return true;
  } catch { return false; }
}

export function rememberFirstAdmission(created:CreatedDraft,view:FormPublication) {
  return consistentReceipt(created,view);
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
    if (consistentReceipt(created,result.value))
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

export async function readFirstPublication(created: CreatedDraft, operationId: string,pin?:FirstCommitPin): Promise<FirstPublication> {
  if (!seedMountedPin(created,operationId,pin)) return reconcile(created);
  const result = await readPublication(created.id, operationId, created.observation.scope).catch(() => undefined);
  if (!result || Result.isError(result)) return reconcile(created);
  const view = result.value;
  if (view?.id !== operationId || !consistentReceipt(created,view,pin))
    return reconcile(created);
  if (view.status === "refused") return refusal(view);
  if (view.status === "failed" || view.status === "completed") return finished(view);
  if (["queued","checking","committing","published","rolling_out"].includes(view.status)) return { kind: "watch", operationId };
  return reconcile(created);
}

function finished(view: FormPublication): FirstPublication {
  if (view.status === "failed" && !view.committedAt && !view.outcome)
    return { kind: "retained", message: view.failureReason ?? "Publication failed before commit. Your draft was kept." };
  const failure = view.status === "failed" ? ` Processing failed: ${view.failureReason ?? "check the publication status"}.` : "";
  const receipt = view.outcome==="unchanged" ? `No new version was created. The draft matched v${view.definitionNumber}.` : `v${view.definitionNumber} was published.`;
  return { kind: "live", message: receipt + failure };
}
