import "server-only";
import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { formPublishFlag } from "@/lib/feature-flags/form-publish.server";
import { Result, toResult } from "@/lib/result";
import type { Form } from "@/types";

async function loadChangeCount(form: Form) {
  const session = await auth();
  const api = new EndatixApi(session?.accessToken);
  const diff = toResult(await api.forms.drafts.compare(form.id), {
    fallbackMessage: "Could not read unpublished changes.",
    logMessage: "Failed to compare the draft for Overview.",
    loggerName: "forms.overview",
  });
  if (
    Result.isSuccess(diff) &&
    diff.value.publishedNumber === form.activeNumber
  ) {
    return diff.value.changes?.length;
  }
}

/** The form detail already passed the API's forms.view gate, also required by the comparison. */
export async function loadVersionDetails(
  form: Form,
  access: Awaited<ReturnType<typeof authorization>>,
) {
  if (!(await formPublishFlag())) return;
  const comparison = form.activeNumber != null && form.hasUnpublishedChanges
    ? loadChangeCount(form) : undefined;
  const grant = await access.checkPermission(Permissions.Forms.Edit);
  return { canEdit: grant.success, comparison };
}
