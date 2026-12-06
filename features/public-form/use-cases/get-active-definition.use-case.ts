import { auth } from "@/auth";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { ActiveDefinition } from "@/types";

export type GetDefinitionQuery = {
  formId: string;
};

/** The form's active definition, read with the request's `auth()` credential, or anonymously without one. */
export const getActiveDefinitionUseCase = async ({
  formId,
}: GetDefinitionQuery): Promise<Result<ActiveDefinition>> => {
  const session = await auth();
  const result = await new EndatixApi(session?.accessToken).forms.getActiveDefinition(formId);
  if (ApiResult.isSuccess(result)) {
    return Result.success(result.data);
  }

  const errorMessage = `Failed to load form: ${result.error.message}`;
  console.error(errorMessage);
  return Result.error(errorMessage);
};
