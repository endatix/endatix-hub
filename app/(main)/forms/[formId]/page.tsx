import { authorization } from "@/features/auth/authorization";
import { FormWorkspaceHeader } from "@/features/forms/form-workspace";
import { loadWorkspaceForm } from "@/features/forms/form-workspace/load-workspace-form.server";
import { FormLoadError } from "@/features/forms/form-workspace/ui/form-load-error";
import { FormSummaryCards } from "@/features/forms/form-workspace/ui/form-summary-cards";
import { loadVersionDetails } from "@/features/forms/form-workspace/load-version-details.server";
import { Result } from "@/lib/result";

type Params = { params: Promise<{ formId: string }> };

/** A form's home: its facts at a glance. Its settings are edited on the Settings page. */
export default async function FormOverviewPage({ params }: Readonly<Params>) {
  const access = await authorization();
  await access.requireHubAccess();

  const { formId } = await params;
  const result = await loadWorkspaceForm(formId, "overview");
  if (Result.isError(result)) return <FormLoadError result={result} />;
  const form = result.value;
  const version = await loadVersionDetails(form, access);
  return (
    <div className="container py-6">
      <FormWorkspaceHeader
        title={form.name}
        description={form.description}
      />
      <FormSummaryCards form={form} version={version} className="[--grid-card-min:260px]" />
    </div>
  );
}
