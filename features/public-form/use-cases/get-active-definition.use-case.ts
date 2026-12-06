import { auth } from "@/auth";
import { EndatixApi } from "@/lib/endatix-api";
import { Result, toResult } from "@/lib/result";
import { ActiveDefinition } from "@/types";

export type GetDefinitionQuery = {
  formId: string;
};

/** The form's active definition, read with the request's `auth()` credential, or anonymously without one. */
export const getActiveDefinitionUseCase = async ({
  formId,
}: GetDefinitionQuery): Promise<Result<ActiveDefinition>> => {
  const session = await auth();
  const result = toResult(
    await new EndatixApi(session?.accessToken).forms.getActiveDefinition(
      formId,
    ),
  );
  if (Result.isSuccess(result) && result.value) {
    return result;
  }

  return loadFailure(result);
};

/** A failed read, or a success with an empty body, as an error that keeps the API's code, trace id and status. */
function loadFailure(
  result: Result<ActiveDefinition | null>,
): Result<ActiveDefinition> {
  const reason = Result.isError(result)
    ? result.message
    : "the form has no active definition";
  const message = `Failed to load form: ${reason}`;
  console.error(message);
  return Result.isError(result)
    ? { ...result, message }
    : Result.error(message);
}
