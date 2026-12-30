"use server";

import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import type { Submission } from "@/lib/endatix-api/submissions/types";
import { Result, toResult } from "@/lib/result";
import type { ActiveDefinition } from "@/types";
import { revalidatePath } from "next/cache";
import {
  FORM_TAKES_NO_RESPONSES,
  SAMPLE_FAILED,
} from "./sample-response-messages";
import { SAMPLE_PERMISSIONS } from "./sample-response-permissions";

const LOGGER_NAME = "submissions.sample-response";

export type SampleDefinition = {
  jsonData: string;
  customQuestions?: string[];
};

/** The live version of the form, which a respondent would get. */
export async function loadSampleDefinitionAction(
  formId: string,
): Promise<Result<SampleDefinition>> {
  const api = await authorizedApi();
  const result = toResult<ActiveDefinition, SampleDefinition>(
    await api.forms.getActiveDefinition(formId),
    {
      ...failureOptions("Failed to load a form for a sample response."),
      mapData: ({ jsonData, customQuestions }) => ({
        jsonData,
        customQuestions,
      }),
    },
  );
  return withFormClosedMessage(result);
}

/** Adds a completed test response. Returns its id only: the API's answer also holds its token. */
export async function addSampleResponseAction(
  formId: string,
  data: Record<string, unknown>,
): Promise<Result<string>> {
  const api = await authorizedApi();
  const result = toResult<Submission, string>(
    await api.submissions.createTest(formId, data),
    {
      ...failureOptions("Failed to add a sample response."),
      mapData: ({ id }) => id,
    },
  );
  if (Result.isError(result)) return withFormClosedMessage(result);
  revalidatePath(`/forms/${formId}/submissions`);
  revalidatePath(`/forms/${formId}`);
  return result;
}

/** The API answers "not found" for a form that was closed since the page loaded. */
function withFormClosedMessage<T>(result: Result<T>): Result<T> {
  return Result.isError(result) && result.statusCode === 404
    ? { ...result, message: FORM_TAKES_NO_RESPONSES }
    : result;
}

async function authorizedApi(): Promise<EndatixApi> {
  const session = await auth();
  const { requireAllPermissions } = await authorization(session);
  await requireAllPermissions(SAMPLE_PERMISSIONS);
  return new EndatixApi(session?.accessToken);
}

function failureOptions(logMessage: string) {
  return {
    fallbackMessage: SAMPLE_FAILED,
    logMessage,
    loggerName: LOGGER_NAME,
  };
}
