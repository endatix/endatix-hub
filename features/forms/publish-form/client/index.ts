import { toast } from "@/components/ui/toast";
import { formRoutes } from "@/lib/routes/form-routes";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { startFirstPublication, type CreatedForm } from "../first-publication";

export async function openCreatedForm(form: CreatedForm, router: AppRouterInstance) {
  if ("unlinkedThread" in form) {
    toast.warning({
      title: "Form created; conversation link not confirmed",
      description: `Your conversation ${form.unlinkedThread} is still open. Publication was not started.`,
      action: { label: "Open draft", onClick: () => router.push(formRoutes.design(form.id)) },
    });
    return;
  }
  router.push(await createdFormDestination(form));
}

async function createdFormDestination(form:CreatedForm) {
  if ("observation" in form) {
    if (form.review) return formRoutes.design(form.id, { version: form.observation.version });
    const result = await startFirstPublication(form);
    if (result.kind === "watch") {
      return formRoutes.design(form.id, { operationId: result.operationId, version: form.observation.version });
    }
    toast.info(result.message);
  } else if (form.notice) {
    toast.info(form.notice);
  } else {
    toast.success("Form created successfully");
  }
  return formRoutes.design(form.id);
}
