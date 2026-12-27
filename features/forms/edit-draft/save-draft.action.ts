"use server";

import { Permissions } from "@/features/auth/authorization";
import type { EndatixApi } from "@/lib/endatix-api";
import type { DraftAcknowledgement } from "@/lib/endatix-api/forms/draft-types";
import {
  ApiErrorType,
  isAuthError,
  isValidationError,
  type ApiError,
} from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import type {
  DraftWrite,
  WriteResult,
} from "@/lib/survey-features/draft-autosave/controller";
import { inTime } from "@/lib/utils/in-time";
import {
  designerForms,
  movedDraft,
  type DesignerOwner,
} from "./designer-access.server";
import { sameSurvey } from "@/lib/survey-features/draft-autosave/same-survey";

/** An autosave's reply names the new version without its survey; the designer already holds that. */
export type DraftSaveReply =
  | WriteResult
  | { kind: "acknowledged"; acknowledgement: DraftAcknowledgement };

/** Trying the same save again can succeed; it may even have reached the draft. */
const PASSING = new Set([
  ApiErrorType.NetworkError,
  ApiErrorType.ServerError,
  ApiErrorType.RateLimitError,
  // The API took the save, but its answer could not be read.
  ApiErrorType.JsonParseError,
]);

function failureKind(reply: ApiError) {
  if (isAuthError(reply)) return "auth";
  if (PASSING.has(reply.error.type)) return "offline";
  // Only the API's own 400 is about the survey; the author must change it before a retry.
  const isRefusedSurvey =
    isValidationError(reply) && reply.error.details?.statusCode === 400;
  return isRefusedSurvey ? "rejected" : "error";
}

function failure(reply: ApiError): WriteResult {
  const failed = toResult(reply, {
    fallbackMessage: "Could not save the draft. Try again.",
    logMessage: "Draft save failed.",
    loggerName: "forms.draft",
  });
  return {
    kind: failureKind(reply),
    message: Result.isError(failed) ? failed.message : "Try again.",
  };
}

function write(
  drafts: EndatixApi["forms"]["drafts"],
  formId: string,
  { version, baselineToken, jsonData, batch }: DraftWrite,
) {
  const observed = { version, baselineToken };
  return batch
    ? drafts.append(formId, observed, { ...batch, jsonData })
    : drafts.replace(formId, observed, jsonData);
}

/**
 * Longer than the 30 s the API gives a database command, so its own answer comes first, and shorter
 * than the browser's limit. The browser sends one server action at a time: the next save waits for this one.
 */
const ANSWER_WITHIN_MS = 45_000;
const NO_ANSWER: WriteResult = {
  kind: "offline",
  message: "The server did not answer in time.",
};

async function save(
  owner: DesignerOwner,
  request: DraftWrite,
): Promise<DraftSaveReply> {
  const access = await designerForms(
    Permissions.Forms.Edit,
    "You don't have permission to edit this form.",
    owner,
  );
  if (!("forms" in access)) {
    const { needsSignIn, message } = access;
    return { kind: needsSignIn ? "auth" : "error", message };
  }

  const { forms } = access;
  const reply = await write(forms.drafts, owner.formId, request);
  if (!reply.success) {
    const theirs = await movedDraft(forms, owner.formId, reply);
    if (!theirs) return failure(reply);
    // The API does not know a repeated save. A draft that holds this very survey is that save.
    const isLanded = sameSurvey(theirs.jsonData, request.jsonData);
    return { kind: isLanded ? "saved" : "stale", head: theirs };
  }
  if ("jsonData" in reply.data) return { kind: "saved", head: reply.data };
  return reply.data.saveNo === request.batch?.saveNo
    ? { kind: "acknowledged", acknowledgement: reply.data }
    : { kind: "error", message: "The server did not confirm this save." };
}

/**
 * Saves the designer's survey to the form's draft: its journal, or the whole survey without one.
 * The live form does not change, and no page is refreshed: that would read the whole designer
 * again after every pause in typing.
 */
export async function saveDraftAction(
  owner: DesignerOwner,
  request: DraftWrite,
): Promise<DraftSaveReply> {
  return inTime<DraftSaveReply>(
    save(owner, request),
    ANSWER_WITHIN_MS,
    NO_ANSWER,
  );
}
