import { TelemetryLogger } from "@/features/telemetry";
import { ApiErrorType, ApiResult, EndatixApi, type Submission } from "@/lib/endatix-api";
import { ownResponse, type FormStorageAccess, type ResponseToken } from "../../types";
import type { FormStorageGateRunContext } from "./gate-context";
import { startedDefinitionJson } from "./load-active-definition";

/** The API could not answer, which is not the same as a response that ended or is refused. */
const OUTAGES: ReadonlySet<ApiErrorType> = new Set([
  ApiErrorType.NetworkError,
  ApiErrorType.ServerError,
  ApiErrorType.RateLimitError,
]);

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
  if (ApiResult.isError(read)) {
    logOutage(gate.formId, read.error.type);
    return access;
  }
  const isOther = Boolean(gate.submissionId) && gate.submissionId !== read.data.id;
  return isOther
    ? access
    : { ...access, startedDefinitionJson: startedDefinitionJson(read.data) };
}

function logOutage(formId: string, errorType: ApiErrorType) {
  if (!OUTAGES.has(errorType)) return;
  TelemetryLogger.error(
    "Failed to read the respondent's own response",
    new Error(errorType),
    { formId },
    "form-access.started-version",
  );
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
