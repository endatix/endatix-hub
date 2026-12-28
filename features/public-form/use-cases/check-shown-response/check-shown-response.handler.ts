import {
  ShownResponseSchema,
  type ShownResponse,
} from "@/features/public-form/application/shown-response";
import { respondentTokenStore } from "@/features/public-form/infrastructure/respondent-token-store.server";
import {
  apiResponses,
  setResponseCachingHeaders,
  toApiResponse,
} from "@/lib/utils/route-handlers";
import { checkShownResponse } from "./check-shown-response.use-case";

type RouteContext = { params: Promise<{ formId: string }> };

/** Answers with nothing but the state: not the token, and not the answers. */
async function getHandler(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const { formId } = await context.params;
  const shown = readShown(new URL(request.url).searchParams);
  if (!formId || !shown) {
    return apiResponses.badRequest({
      detail: "A form and a response are required",
    });
  }

  const tokenStore = await respondentTokenStore(formId, shown.submissionId);
  const response = toApiResponse(
    await checkShownResponse({ formId, tokenStore, shown }),
  );
  setResponseCachingHeaders(response, { storeMode: "noStore" });
  return response;
}

function readShown(params: URLSearchParams): ShownResponse | undefined {
  return ShownResponseSchema.safeParse({
    submissionId: params.get("submissionId"),
    isKept: params.get("isKept") === "true",
  }).data;
}

export const checkShownResponseHandlers = { GET: getHandler };
