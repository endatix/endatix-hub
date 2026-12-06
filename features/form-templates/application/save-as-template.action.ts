"use server";

import { authorization } from "@/features/auth";
import { TelemetryLogger } from "@/features/telemetry";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { auth } from "@/auth";

export type SaveAsTemplateRequest = {
  formId: string;
  name: string;
  description?: string;
};

const LOGGER_NAME = "form-templates";

export type SaveAsTemplateResult = Result<string>;

async function readTemplateJson(
  api: EndatixApi,
  formId: string,
): Promise<Result<string>> {
  const result = await api.forms.getActiveDefinition(formId);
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
