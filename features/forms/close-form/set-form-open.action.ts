"use server";

import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { Result, toResult, type ResultType } from "@/lib/result";
import { revalidatePath } from "next/cache";

/** Opens or closes a published form. The API asks for the same two form permissions. */
export async function setFormOpenAction(
  formId: string,
  isOpen: boolean,
): Promise<ResultType<void>> {
  const session = await auth();
  const { requireAllPermissions } = await authorization(session);
  await requireAllPermissions([
    Permissions.Access.Hub,
    Permissions.Forms.Edit,
    Permissions.Forms.Publish,
  ]);

  const api = new EndatixApi(session?.accessToken);
  const updated = await api.forms.update(formId, { isEnabled: isOpen });
  const result = toResult(updated, {
    fallbackMessage: `Could not ${isOpen ? "open" : "close"} the form.`,
    logMessage: "Opening or closing a form failed.",
    loggerName: "forms.close-form",
    mapData: () => undefined,
  });
  if (Result.isSuccess(result)) {
    revalidatePath("/forms");
    revalidatePath(`/forms/${formId}`, "layout");
  }
  return result;
}
