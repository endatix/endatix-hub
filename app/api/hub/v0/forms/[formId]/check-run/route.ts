import type { NextRequest, NextResponse } from "next/server";
import { publicationsOf } from "@/features/forms/publish-form/check-run.server";
import { failedRead } from "@/features/forms/publish-form/failed-read.server";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormPublication } from "@/lib/endatix-api/forms/publication-types";
import type { ApiResult } from "@/lib/endatix-api/types";
import {
  apiResponses,
  parseJsonBody,
  toApiResponse,
} from "@/lib/utils/route-handlers";

type RouteParams = { params: Promise<{ formId: string }> };

function answer(result: ApiResult<FormPublication>): NextResponse {
  const response = toApiResponse(
    result.success ? result : failedRead(result, "Publication check failed."),
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}

/**
 * POST: runs the publication checks on the draft that the page has, and publishes nothing. The same draft gets
 * the run it already had; `refresh` checks it again. A route and not a server action: a tab runs its actions one
 * at a time, and a check must not hold up a save or a publish.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const access = await publicationsOf();
  if (access.refusal) return access.refusal;
  // A page of another origin can only send JSON when the Hub allows it, which it does not.
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return apiResponses.badRequest({ detail: "Send the draft as JSON." });
  const body = await parseJsonBody<DraftObservation & { refresh?: boolean }>(
    request,
  );
  if (!body.ok) return body.error;
  if (!body.value?.version)
    return apiResponses.badRequest({ detail: "Name the draft's version." });
  const { version, baselineToken, refresh } = body.value;
  const { formId } = await params;
  return answer(
    await access.publications.check(
      formId,
      { version, baselineToken },
      { refresh: refresh === true },
    ),
  );
}

/** GET: how far the check run `?id=` is. */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const access = await publicationsOf();
  if (access.refusal) return access.refusal;
  const { formId } = await params;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  return answer(await access.publications.get(formId, id));
}
