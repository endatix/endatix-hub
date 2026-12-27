import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { runCreateFormFromTemplate } from "@/features/form-templates/application/run-create-form-from-template.client";
import { createFormFromStarterAction } from "@/features/forms/starter-templates/create-starter-form.action";
import { openCreatedForm } from "@/features/forms/starter-templates/open-created-form.client";
import type { TemplateChoice } from "@/features/forms/ui/template-choice";

/** Creates the form from the chosen template and opens it in the designer. */
export async function createFormFromChoice(
  choice: TemplateChoice,
  router: AppRouterInstance,
  folderId?: string,
): Promise<void> {
  if (choice.kind === "starter") {
    const starterId = choice.template.id;
    await openCreatedForm(
      createFormFromStarterAction({ starterId, folderId }),
      router,
    );
    return;
  }
  await runCreateFormFromTemplate(choice.template.id, router, folderId);
}
