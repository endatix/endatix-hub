import { auth } from "@/auth";
import { createFormAccessTokenUseCase } from "@/features/public-form/use-cases/create-form-access-token.use-case";
import type { CreateFormAccessTokenRequest } from "@/lib/endatix-api/forms/types";
import {
  apiResponses,
  parseOptionalJsonBody,
  setResponseCachingHeaders,
  toApiResponse,
} from "@/lib/utils/route-handlers";

/**
 * Creates a form access JWT on the Endatix API using the Hub session (httpOnly cookie) so the browser never sends the user access token to the API origin.
 * A share link sends its token in the body. Otherwise the respondent's own response is read from the httpOnly cookie here.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ formId: string }> },
): Promise<Response> {
  const { formId } = await context.params;
  if (!formId) {
    return apiResponses.badRequest({ detail: "Form ID is required" });
  }

  const parsedBody = await parseOptionalJsonBody<CreateFormAccessTokenRequest>(
    request,
    {},
  );
  if (!parsedBody.ok) {
    return parsedBody.error;
  }

  const session = await auth();
  const result = await createFormAccessTokenUseCase({
    formId,
    request: parsedBody.value,
    hubAccessToken: session?.accessToken,
  });

  const response = toApiResponse(result);
  setResponseCachingHeaders(response, { storeMode: "noStore" });

  return response;
}
