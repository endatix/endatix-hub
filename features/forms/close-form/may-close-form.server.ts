import { Permissions } from "@/features/auth/authorization";
import type { IAuthorizationService } from "@/features/auth/authorization/domain/authorization-service";
import type { Form } from "@/types";
import { formStatusOf } from "../form-workspace/form-status";

/** Whether to offer closing or opening the form: it was published, and this person may do it. */
export async function mayCloseForm(
  form: Form,
  { checkAllPermissions }: Pick<IAuthorizationService, "checkAllPermissions">,
): Promise<boolean> {
  if (formStatusOf(form).state === "notPublished") return false;
  const granted = await checkAllPermissions([
    Permissions.Forms.Edit,
    Permissions.Forms.Publish,
  ]);
  return granted.success;
}
