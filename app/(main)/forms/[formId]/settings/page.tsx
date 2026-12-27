import { authorization } from "@/features/auth/authorization";
import { mayCloseForm } from "@/features/forms/close-form/may-close-form.server";
import { FormWorkspaceHeader } from "@/features/forms/form-workspace";
import { loadWorkspaceForm } from "@/features/forms/form-workspace/load-workspace-form.server";
import { FormLoadError } from "@/features/forms/form-workspace/ui/form-load-error";
import FormDetails from "@/features/forms/ui/form-details";
import { PdfSettingsSection } from "@/features/forms/set-pdf-theme/pdf-settings-section";
import { FilterableQuestionsSection } from "@/features/submissions/choose-filterable-questions";
import { Result } from "@/lib/result";
import type { Form } from "@/types";
import { Suspense } from "react";

type Params = { params: Promise<{ formId: string }> };

/**
 * Everything about a form that is not its design: going live, respondent rules, folder,
 * metadata, webhooks and the questions the submissions grid can filter. Kept as one page
 * until the settings revamp splits it by concern.
 */
export default async function FormSettingsPage({ params }: Readonly<Params>) {
  const access = await authorization();
  await access.requireHubAccess();

  const { formId } = await params;
  const form = await loadWorkspaceForm(formId, "settings");
  if (Result.isError(form)) return <FormLoadError result={form} />;

  const mayClose = await mayCloseForm(form.value, access);
  return <FormSettings form={form.value} mayClose={mayClose} />;
}

type SettingsProps = { form: Form; mayClose: boolean };

function FormSettings({ form, mayClose }: Readonly<SettingsProps>) {
  return (
    <div className="container py-6">
      <FormWorkspaceHeader title="Settings" />
      <FormDetails form={form} enableEditing mayClose={mayClose} />
      <Suspense fallback={null}>
        <PdfSettingsSection formId={form.id} />
      </Suspense>
      <Suspense fallback={null}>
        <FilterableQuestionsSection formId={form.id} />
      </Suspense>
    </div>
  );
}
