import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { readHubGuide } from "@/features/hub-guide/read-hub-guide.server";
import { apiResponses } from "@/lib/utils/route-handlers";

/** GET: what the Hub remembers about the signed-in person. `null` when there is nothing, or no answer. */
export async function GET(): Promise<Response> {
  const session = await auth();
  const { checkPermission } = await authorization(session);
  const isAllowed = (await checkPermission(Permissions.Access.Hub)).success;
  const response = isAllowed
    ? Response.json((await readHubGuide(session)) ?? null)
    : apiResponses.forbidden({ detail: "Forbidden" });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
