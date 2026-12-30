"use server";

import { authorization } from "@/features/auth";
import { TelemetryLogger } from "@/features/telemetry";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { isNeverPublished } from "@/lib/forms/is-never-published";
import { Result } from "@/lib/result";
import { auth } from "@/auth";

export type SaveAsTemplateRequest = {
  formId: string;
  name: string;
  description?: string;
};

const LOGGER_NAME = "form-templates";

export type SaveAsTemplateResult = Result<string>;

/**
 * What a template is made from: the live version, or the draft of a form nobody has published. Such a
 * form has no version a respondent can read, and its edits are all in the draft.
 */
async function readFormJson(
  api: EndatixApi,
  formId: string,
): Promise<ApiResult<{ jsonData: string }>> {
  const form = await api.forms.get(formId);
  if (ApiResult.isError(form)) return form;
  return isNeverPublished(form.data)
    ? api.forms.drafts.get(formId)
    : api.forms.getActiveDefinition(formId);
}

async function readTemplateJson(
  api: EndatixApi,
  formId: string,
): Promise<Result<string>> {
  const result = await readFormJson(api, formId);
  if (ApiResult.isError(result)) {
    TelemetryLogger.error(
      "Failed to load the form definition for a template",
      result.error,
      { formId },
      LOGGER_NAME,
    );
    return Result.error("Failed to save form as template");
  }

  const jsonData = result.data?.jsonData;
  return jsonData
    ? Result.success(jsonData)
    : Result.error("Form definition not found or has no data");
}

export async function saveAsTemplateAction(
  request: SaveAsTemplateRequest,
): Promise<SaveAsTemplateResult | never> {
  const { requireHubAccess } = await authorization();
  await requireHubAccess();

  try {
    const session = await auth();
    const api = new EndatixApi(session?.accessToken);
    const definition = await readTemplateJson(api, request.formId);
    if (Result.isError(definition)) {
      return definition;
    }

    const templateResult = await api.formTemplates.create({
      name: request.name,
      description: request.description || "",
      jsonData: definition.value,
    });

    if (ApiResult.isError(templateResult)) {
      return Result.error(
        templateResult.error.message || "Failed to create template",
      );
    }

    if (templateResult.data.id) {
      return Result.success(templateResult.data.id);
    }

    return Result.error("Failed to create template");
  } catch (error) {
    TelemetryLogger.error(
      "Failed to save form as template",
      error,
      {},
      LOGGER_NAME,
    );
    return Result.error("Failed to save form as template");
  }
}
