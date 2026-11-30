"use server";

import { auth } from "@/auth";
import { editorScope } from "../edit-draft/editor-scope";
import { authorization, Permissions, isPermissionDenied, isAuthenticationRequired, isInvalidTokenError, type AuthorizationError } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import type { StartPublicationRequest } from "@/lib/endatix-api/forms/types";
import { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { formPublishFlag } from "@/lib/feature-flags/form-publish.server";
import { Result, toResult } from "@/lib/result";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import { matchesComparison, observedExportStatus } from "./status-observation";
import { revalidateFormSummaries } from "../form-workspace/revalidate-form-summaries.server";

const errors = {
  fallbackMessage: "Could not read publication data.",
  logMessage: "Form publication request failed.",
  loggerName: "forms.publish",
};
const grants = [Permissions.Access.Hub, Permissions.Forms.Edit, Permissions.Forms.Publish];
const signInRequired = () => ApiResult.authError<never>("Sign in to the account that opened this draft.", undefined, {statusCode:401});

function accessFailure(failure:AuthorizationError,message:string) {
  if (isAuthenticationRequired(failure) || isInvalidTokenError(failure)) return signInRequired();
  if (isPermissionDenied(failure)) return ApiResult.forbiddenError<never>(message,undefined,{statusCode:403});
  return ApiResult.serverError<never>(failure.error.message,{statusCode:503});
}

async function publicationRequest<T>(
  run: (forms: EndatixApi["forms"], access:Awaited<ReturnType<typeof authorization>>) => Promise<ApiResult<T>>,
  required: string[] = grants,
) {
  const session = await auth();
  if (!session?.accessToken || session.error) return signInRequired();
  const access = await authorization(session);
  const grant = await access.checkAllPermissions(required);
  if (!grant.success) return accessFailure(grant,required === grants ? "You cannot publish this form." : "You cannot read the draft details.");
  if (!(await formPublishFlag()))
    return ApiResult.validationError<T>(
      "The editor mode changed. Reopen the designer.", "editor_mode_changed",
    );
  return run(new EndatixApi(session.accessToken).forms,access);
}

export async function readChecks(formId: string,scope:string) {
  return toResult(
    await reviewedRequest(formId,scope,(forms) => forms.drafts.checks(formId)),
    errors,
  );
}

export async function readComparison(formId: string,scope:string) {
  return toResult(
    await reviewedRequest(formId,scope,(forms) => forms.drafts.compare(formId)),
    errors,
  );
}

export async function readHead(formId: string,scope:string) {
  return toResult(
    await reviewedRequest(formId,scope,(forms) => forms.drafts.get(formId)),
    errors,
  );
}

export async function readLiveDefinition(formId:string, scope:string) {
  return toResult(await reviewedRequest(formId,scope,forms=>forms.get(formId)), {
    ...errors, mapData:form=>({id:form.activeDefinitionId,number:form.activeNumber}),
  });
}

export async function startPublication(
  formId: string,
  reviewed: DraftObservation & {scope:string},
  request: StartPublicationRequest,
) {
  const response = await reviewedRequest(formId, reviewed.scope, forms => forms.publications.start(formId, reviewed, request));
  // Publication continues on the server if the editor leaves before the next poll.
  if (response.success) revalidateFormSummaries(formId);
  return {
    result: toResult(response, errors),
    stale: response.success ? undefined : response.error.details?.draft,
  };
}

function scopedRequest<T>(formId:string, scope:string, run:(forms:EndatixApi["forms"])=>Promise<ApiResult<T>>) {
  return async (forms:EndatixApi["forms"],access:Awaited<ReturnType<typeof authorization>>) => {
    const actor = await access.getAuthorizationData();
    if (!actor.success) return accessFailure(actor,"You cannot access this draft.");
    if (editorScope(actor.data, formId) !== scope)
      return signInRequired();
    return run(forms);
  };
}

function reviewedRequest<T>(formId:string, scope:string, run:(forms:EndatixApi["forms"])=>Promise<ApiResult<T>>) {
  return publicationRequest(scopedRequest(formId, scope, run));
}

const editorReads = [Permissions.Access.Hub, Permissions.Forms.Edit, Permissions.Forms.View];

type StatusObservation = DraftObservation & {scope: string; activeNumber?: number | null; hasUnpublishedChanges: boolean};

function statusChanged(current:{activeNumber?:number|null;hasUnpublishedChanges?:boolean|null}, observed:StatusObservation) {
  if (typeof current.hasUnpublishedChanges==="boolean" && current.hasUnpublishedChanges!==observed.hasUnpublishedChanges) return true;
  return current.activeNumber !== undefined && current.activeNumber !== (observed.activeNumber ?? null);
}

function readSavedDiff(forms: EndatixApi["forms"], formId: string, observed: StatusObservation) {
  if (!observed.hasUnpublishedChanges || observed.activeNumber == null) return;
  return forms.drafts.compare(formId);
}

async function editorStatus(forms: EndatixApi["forms"], formId: string, observed: StatusObservation) {
  const [form, comparison, check] = await Promise.all([
    forms.get(formId),
    readSavedDiff(forms, formId, observed),
    observed.hasUnpublishedChanges ? forms.publications.latestCheck(formId, observed) : undefined,
  ]);
  if (!form.success) return form;
  const live = form.data;
  const moved = statusChanged(live,observed);
  const fresh = moved ? await forms.drafts.get(formId) : undefined;
  if (fresh && !fresh.success) return fresh;
  const diff = comparison?.success && matchesComparison(observed, comparison.data) ? comparison.data : undefined;
  return ApiResult.success({
    activeNumber: live.activeNumber, publishedAt: live.publishedAt, publishedBy: live.publishedBy,
    diff: moved ? undefined : diff, fresh: fresh?.data,
    check: moved ? "Pending" : observedExportStatus(check, observed, formId),
  });
}

export async function readEditorStatus(formId: string, observed: StatusObservation) {
  const read = scopedRequest(formId, observed.scope, forms => editorStatus(forms, formId, observed));
  return toResult(await publicationRequest(read, editorReads), errors);
}

export async function startCheck(formId:string, observed:DraftObservation & {scope:string}, refresh:boolean) {
  return toResult(await reviewedRequest(formId, observed.scope, forms => forms.publications.check(formId, observed, refresh)), errors);
}

export async function latestCheck(formId:string, observed:DraftObservation & {scope:string}) {
  return toResult(await reviewedRequest(formId, observed.scope, forms => forms.publications.latestCheck(formId, observed)), errors);
}

export async function readEditorCheck(formId:string, observed:DraftObservation & {scope:string}) {
  const read = scopedRequest(formId, observed.scope, forms => forms.publications.latestCheck(formId, observed));
  return toResult(await publicationRequest(read, editorReads), errors);
}

export async function readCheck(formId:string, checkId:string,scope:string) {
  return toResult(await reviewedRequest(formId,scope,forms => forms.publications.getCheck(formId,checkId)), errors);
}

export async function readPublication(formId: string, publicationId: string,scope:string) {
  const result = toResult(
    await reviewedRequest(formId,scope,(forms) =>
      forms.publications.get(formId, publicationId),
    ),
    errors,
  );
  if (Result.isSuccess(result) && (result.value.status === "completed" || result.value.committedAt))
    revalidateFormSummaries(formId);
  return result;
}
