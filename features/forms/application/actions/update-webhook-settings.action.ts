"use server";

import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import {
  EVENT_KEYS,
  WebhookSettingsSchema,
} from "./types/webhook-settings.types";
import type { WebhookSettingsState } from "./types/webhook-settings.types";
import { ServerActionState } from "@/lib/utils/zod-error-utils";
import { buildWebhookConfiguration } from "../webhook-settings-document";

/** The submitted settings as the form sent them; the tag round-trips so a failed save keeps the version read. */
function readSubmittedSettings(formData: FormData) {
  const tag = formData.get("webHookTag");
  const rawData: Record<string, string | boolean> = {
    formId: formData.get("formId") as string,
    useCustomSettings: formData.get("useCustomSettings") === "true",
    webHookTag: typeof tag === "string" ? tag : "",
  };
  EVENT_KEYS.forEach((eventKey) => {
    rawData[`event-${eventKey}-enabled`] = formData.get(`event-${eventKey}-enabled`) === "true";
    rawData[`event-${eventKey}-url`] = (formData.get(`event-${eventKey}-url`) as string) || "";
  });
  return rawData;
}

/** A save changes the settings version: hand the new one back so the next save names it. */
function savedState(eTag: string | undefined): WebhookSettingsState {
  return eTag ? { isSuccess: true, data: { webHookTag: eTag } } : { isSuccess: true };
}

export async function updateWebhookSettingsAction(
  _prevState: WebhookSettingsState,
  formData: FormData,
): Promise<WebhookSettingsState | never> {
  const session = await auth();
  const { requireHubAccess } = await authorization(session);
  await requireHubAccess();

  const rawData = readSubmittedSettings(formData);
  const validatedData = WebhookSettingsSchema.safeParse(rawData);

  if (!validatedData.success) {
    return ServerActionState.fromZodError(validatedData.error, rawData);
  }

  const { formId, useCustomSettings } = validatedData.data;
  const webHookSettingsJson = useCustomSettings
    ? JSON.stringify(buildWebhookConfiguration(validatedData.data))
    : "";
  const webHookTag = rawData.webHookTag as string;
  const api = new EndatixApi(session?.accessToken);
  const result = await api.forms.update(formId, { webHookSettingsJson }, webHookTag ? { webHookTag } : {});

  if (!result.success) {
    console.error("Failed to update webhook settings", result.error);
    return {
      isSuccess: false,
      formErrors: [result.error.message],
      errors: undefined,
      data: rawData,
    };
  }

  return savedState(result.eTag);
}
