"use server";

import type { EndatixApi } from "@/lib/endatix-api";
import {
  isAuthError,
  isNetworkError,
  isValidationError,
  isPreconditionFailed,
  type ApiError,
} from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import type {
  DraftWrite,
  DiscardResult,
  WriteResult,
} from "@/lib/survey-features/draft-autosave/controller";
import { draftWriter } from "./draft-writer.server";
import { revalidateFormSummaries } from "../form-workspace/revalidate-form-summaries.server";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { ReviewedLiveTarget } from "@/lib/endatix-api/forms/types";

type DraftClient = EndatixApi["forms"]["drafts"];
export async function discardDraftAction(formId: string, scope: string, observed: DraftObservation & {liveTarget: ReviewedLiveTarget}): Promise<DiscardResult> {
  const writer = await draftWriter(formId, scope);
  if (!("client" in writer)) return writer;
  const response = await writer.client.discard(formId, {...observed, liveTarget: observed.liveTarget});
  if (isPreconditionFailed(response)) return {kind: "stale", head: response.error.details?.draft};
  const mapped = toResult(response, {loggerName: "forms.draft", logMessage: "Draft discard failed.", fallbackMessage: "Could not discard changes."});
  if (Result.isSuccess(mapped)) {
    revalidateFormSummaries(formId);
    return {kind: "saved", head: mapped.value};
  }
  return {kind: isAuthError(response) ? "auth" : "error", message: mapped.message};
}
function failure(error: ApiError): WriteResult {
  if (isPreconditionFailed(error) && error.error.details?.draft)
    return { kind: "stale", head: error.error.details.draft };
  toResult(error, {
    loggerName: "forms.draft",
    logMessage: "Draft save failed.",
    fallbackMessage: "Could not save draft.",
  });
  const { message } = error.error;
  if (isValidationError(error) && error.error.details?.statusCode === 400) return { kind: "rejected", message };
  if (isAuthError(error)) return { kind: "auth", message };
  return { kind: isNetworkError(error) ? "offline" : "error", message };
}

async function readAcknowledgedHead(
  client: DraftClient,
  formId: string,
  version: string,
): Promise<WriteResult> {
  const current = await client.get(formId);
  if (!current.success)
    return {
      kind: "error",
      message:
        "The server accepted the save, but the draft could not be read back.",
    };
  if (current.data.version !== version)
    return { kind: "stale", head: current.data, acknowledged: true };
  return { kind: "saved", head: current.data };
}

async function replace(client: DraftClient, formId: string, request: DraftWrite): Promise<WriteResult> {
  const proof = request.version === "0" ? request : request.version;
  const result = await client.replace(formId, proof, request.jsonData);
  if (!result.success) return failure(result);
  revalidateFormSummaries(formId);
  return { kind: "saved", head: result.data };
}

export async function saveDraftAction(
  formId: string,
  scope: string,
  request: DraftWrite,
): Promise<WriteResult> {
  const writer = await draftWriter(formId, scope);
  if (!("client" in writer)) return writer;
  const { client } = writer;
  if (!request.batch) return replace(client, formId, request);
  const result = await client.append(formId, request.version === "0" ? request : request.version, request.batch);
  if (!result.success) return failure(result);
  if (result.data.saveNo !== request.batch.saveNo)
    return {
      kind: "error",
      message: "The server did not acknowledge this save.",
    };
  revalidateFormSummaries(formId);
  return readAcknowledgedHead(client, formId, result.data.version);
}
