"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { isConflictError } from "@/lib/endatix-api/shared/api-result";
import { WebhookEndpoints, type SecretReceipt } from "@/lib/endatix-api/webhook-endpoints/webhook-endpoints";
import { Result, toResult } from "@/lib/result";
import { formRoutes } from "@/lib/routes/form-routes";
import type { EndpointChange } from "./types";

const httpsUrl = z.url({ protocol: /^https$/ }).max(2048);
const fields = z.object({
  url: httpsUrl,
  events: z.array(z.string().min(1).max(100)).min(1).max(100),
  description: z.string().max(500),
});
const address = z.object({ id: z.string(), version: z.string() });
const changeSchema = z.discriminatedUnion("kind", [
  fields.extend({ kind: z.literal("create") }),
  fields.extend({ ...address.shape, kind: z.literal("edit") }),
  address.extend({ kind: z.enum(["rotate", "enable", "disable", "delete"]) }),
]);

function toWire(change: EndpointChange) {
  if (!("description" in change)) return change;
  const { description, ...rest } = change;
  return { ...rest, name: description || null };
}

export async function saveEndpointAction(formId: string | null, change: EndpointChange) {
  const session = await auth();
  const { requireAllPermissions } = await authorization(session);
  const grant = formId === null ? Permissions.Tenant.ManageSettings : Permissions.Forms.Edit;
  await requireAllPermissions([Permissions.Access.Hub, grant]);
  const parsed = changeSchema.safeParse(change);
  if (!parsed.success) return Result.validationError<SecretReceipt | null>("Invalid webhook endpoint change.");
  const endpoints = new WebhookEndpoints(new EndatixApi(session?.accessToken));
  const page = formId === null ? "/integrations/webhooks" : formRoutes.webhooks(formId);
  const response = await endpoints.change(formId, toWire(parsed.data));
  // A conflict is expected (a stale version or a legacy-owned destination): show the API's reason, unlogged,
  // and refresh the list so reopening the endpoint carries its current version.
  const conflict = isConflictError(response);
  const result = toResult(response, {
    fallbackMessage: "Could not save the webhook endpoint.",
    ...(conflict ? {} : { logMessage: "Webhook endpoint change failed.", loggerName: "integrations.webhooks" }),
  });
  if (Result.isSuccess(result) || conflict) revalidatePath(page);
  return result;
}
