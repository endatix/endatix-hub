import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { formAccessForbidden } from "../../http/form-access-result";
import type { FormStorageAccess } from "../../types";
import type { FormStorageGateRunContext } from "./gate-context";
import { definitionFields } from "./load-active-definition";

/** Anonymous form definition — public forms only. The read sends no credential, so a Hub session cannot make a private form public. */
export async function anonymousPublicFormStrategy(
  { gate }: FormStorageGateRunContext,
): Promise<Result<FormStorageAccess>> {
  const definitionResult = await new EndatixApi().forms.getActiveDefinition(
    gate.formId,
  );

  if (ApiResult.isError(definitionResult)) {
    return formAccessForbidden("Form access denied");
  }

  return Result.success({
    ...definitionFields(definitionResult.data),
    formId: gate.formId,
    submissionId: gate.submissionId,
    isPublicForm: true,
    canViewFiles: true,
    canUploadFiles: true,
    canDeleteFiles: false,
  });
}
