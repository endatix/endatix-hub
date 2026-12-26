import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { Permissions } from "@/features/auth/authorization/domain/permissions";
import { defineForm } from "@/features/forms/use-cases/design-form/define-form.server";
import type { DefineFormRequest } from "@/lib/endatix-api/agents/types";
import {
  apiResponses,
  parseJsonBody,
  toApiResponse,
} from "@/lib/utils/route-handlers";

/** What a server action may take: `bodySizeLimit` in next.config.ts, which a route does not have. */
const LIMIT = {
  bytes: 20 * 1024 * 1024,
  detail: "This form is too large for the assistant.",
};

/**
 * Sends a prompt to the assistant. A route and not a server action: the browser runs server
 * actions one at a time, so a slow reply would hold the designer's saves and its Publish.
 */
export async function POST(request: Request): Promise<Response> {
  const session = await auth();
  const { checkAllPermissions } = await authorization(session);
  const allowed = await checkAllPermissions([Permissions.Access.Hub]);
  if (!allowed.success)
    return apiResponses.forbidden({
      detail: "You can't use the assistant. Sign in again and retry.",
    });

  // A page of another origin can only send JSON when the Hub allows it, which it does not.
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return apiResponses.badRequest({ detail: "Send the prompt as JSON." });
  const body = await parseJsonBody<DefineFormRequest>(request, {
    limit: LIMIT,
  });
  if (!body.ok) return body.error;
  return toApiResponse(await defineForm(body.value, session?.accessToken));
}
