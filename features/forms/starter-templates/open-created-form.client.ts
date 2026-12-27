import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { toast } from "@/components/ui/toast";
import { Result } from "@/lib/result";
import { toActionFailure } from "@/lib/result/action-failure";
import { formRoutes } from "@/lib/routes/form-routes";

/**
 * Waits for a new form, then opens it in the designer, unless the person has gone to another page
 * meanwhile. False when the form was not created.
 */
export async function openCreatedForm(
  creating: Promise<Result<string>>,
  router: AppRouterInstance,
): Promise<boolean> {
  const startedOn = window.location.pathname;
  const result = await creating.catch(
    toActionFailure<string>(
      "The form may not have been created. Check your forms before you try again.",
    ),
  );
  if (Result.isError(result)) {
    toast.error(result.message);
    return false;
  }
  toast.success("Form created successfully");
  if (window.location.pathname === startedOn) {
    router.push(formRoutes.design(result.value));
  }
  return true;
}
