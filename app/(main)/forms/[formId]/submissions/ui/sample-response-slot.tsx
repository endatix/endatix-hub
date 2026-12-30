import { authorization } from "@/features/auth/authorization";
import { getSession } from "@/features/auth";
import {
  readFormWebhookEvents,
  readTenantWebhookEvents,
  type WebhookEventValues,
} from "@/features/forms/application/webhook-settings-document";
import { getWorkspaceForm } from "@/features/forms/form-workspace/load-workspace-form.server";
import { EndatixApi } from "@/lib/endatix-api";
import { isNeverPublished } from "@/lib/forms/is-never-published";
import { Result, toResult } from "@/lib/result";
import type { Form } from "@/types";
import {
  SAMPLE_PERMISSIONS,
  SampleResponseButton,
} from "@/features/submissions/sample-response";

/** The sample response button, for people who may add one to a form that was published. */
export async function SampleResponseSlot({
  formId,
}: Readonly<{ formId: string }>) {
  const { evaluatePermissions } = await authorization();
  const permissions = await evaluatePermissions(SAMPLE_PERMISSIONS);
  if (!permissions.success) return null;
  if (!SAMPLE_PERMISSIONS.every((name) => permissions.data[name])) return null;

  const form = await getWorkspaceForm(formId);
  if (!form.success || isNeverPublished(form.data)) return null;

  return (
    <SampleResponseButton
      formId={formId}
      isFormOn={form.data.isEnabled}
      webhookNotice={await webhookNotice(form.data)}
    />
  );
}

/** The form's own webhooks apply when it has any settings, else the organization's, as in the API. */
async function webhookNotice(form: Form): Promise<string | undefined> {
  if (!form.isEnabled) return undefined;
  if (form.webHookSettingsJson) {
    return noticeFor(readFormWebhookEvents(form.webHookSettingsJson));
  }
  const settings = toResult(
    await new EndatixApi(await getSession()).tenant.getSettings(),
    {
      fallbackMessage: "Failed to load the webhook settings.",
      logMessage: "Failed to load webhook settings for a sample response.",
      loggerName: "submissions.sample-response",
    },
  );
  return Result.isError(settings)
    ? "If a webhook is set up, it receives the response too, marked as a test."
    : noticeFor(readTenantWebhookEvents(settings.value.webHookSettings));
}

function noticeFor({ SubmissionCompleted: completed }: WebhookEventValues) {
  return completed.enabled && completed.url
    ? "Your webhook receives it too, marked as a test."
    : undefined;
}
