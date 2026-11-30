"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { WebhookEndpoints } from "@/lib/endatix-api/webhook-endpoints/webhook-endpoints";
import { Result, toResult } from "@/lib/result";
import { formRoutes } from "@/lib/routes/form-routes";
import type { EndpointChange } from "./types";

const fields = z.object({ url: z.string(), events: z.array(z.string()).min(1), description: z.string() });
const address = z.object({ id: z.string(), version: z.string().regex(/^[1-9]\d*$/) });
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
  if (!parsed.success) return Result.validationError<string | null>("Invalid webhook endpoint change.");
  const endpoints = new WebhookEndpoints(new EndatixApi(session?.accessToken));
  const result = toResult(await endpoints.change(formId, toWire(parsed.data)), {
    fallbackMessage: "Could not save the webhook endpoint.",
    logMessage: "Webhook endpoint change failed.", loggerName: "integrations.webhooks",
  });
  if (Result.isSuccess(result)) revalidatePath(formId === null ? "/integrations/webhooks" : formRoutes.webhooks(formId));
  return result;
}
