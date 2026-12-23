import { ApiResult, EndatixApi, type Submission } from "@/lib/endatix-api";
import { ownResponse, type FormStorageAccess, type ResponseToken } from "../../types";
import type { FormStorageGateRunContext } from "./gate-context";

/**
 * Adds the version a signed-in reader's own response was started on to an access the form's rule
 * already gave. The response opens nothing by itself: one that ended or is refused adds nothing.
 */
export async function withStartedVersion(
  { gate, hubAccessToken, withDefinition }: FormStorageGateRunContext,
  access: FormStorageAccess,
): Promise<FormStorageAccess> {
  const response = gate[ownResponse];
  if (!response || !withDefinition || !access.canViewFiles) return access;

  const read = await readResponse(gate.formId, response, hubAccessToken);
  if (ApiResult.isError(read)) return access;
  const { id, formDefinition } = read.data;
  const isOther = Boolean(gate.submissionId) && gate.submissionId !== id;
  return isOther
    ? access
    : { ...access, startedDefinitionJson: formDefinition?.jsonData };
}

/** Read with the session, because the API gives a private form's definition only to a signed-in reader. */
function readResponse(
  formId: string,
  { token, tokenType }: ResponseToken,
  hubAccessToken?: string,
): Promise<ApiResult<Submission>> {
  const submissions = new EndatixApi(hubAccessToken).submissions.public;
  return tokenType === "AccessToken"
    ? submissions.getByAccessToken(formId, token)
    : submissions.getByToken(formId, token);
}
