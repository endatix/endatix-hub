import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { toast } from "@/components/ui/toast";
import { Result } from "@/lib/result";
import { formRoutes } from "@/lib/routes/form-routes";

/** Waits for a new form, then opens it in the designer. False when it was not created. */
export async function openCreatedForm(
  creating: Promise<Result<string>>,
  router: AppRouterInstance,
): Promise<boolean> {
  const result = await creating.catch(() =>
    Result.error<string>("Failed to create the form."),
  );
  if (Result.isError(result)) {
    toast.error(result.message);
    return false;
  }
  toast.success("Form created successfully");
  router.push(formRoutes.design(result.value));
  return true;
}
