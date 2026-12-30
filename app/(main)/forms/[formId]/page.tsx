import { authorization, Permissions } from "@/features/auth/authorization";
import { mayCloseForm } from "@/features/forms/close-form/may-close-form.server";
import { CloseOrOpenForm } from "@/features/forms/close-form/ui/close-or-open-form";
import { RefreshWhenRestored } from "@/features/forms/ui/refresh-when-restored";
import { FormWorkspaceHeader } from "@/features/forms/form-workspace";
import { loadWorkspaceForm } from "@/features/forms/form-workspace/load-workspace-form.server";
import { FormLoadError } from "@/features/forms/form-workspace/ui/form-load-error";
import { FormSummaryCards } from "@/features/forms/form-workspace/ui/form-summary-cards";
import { Result } from "@/lib/result";
import type { Form } from "@/types";

type Params = { params: Promise<{ formId: string }> };

/** A form's home: its facts at a glance. Its settings are edited on the Settings page. */
export default async function FormOverviewPage({ params }: Readonly<Params>) {
  const access = await authorization();
  await access.requireHubAccess();

  const { formId } = await params;
  const form = await loadWorkspaceForm(formId, "overview");
  if (Result.isError(form)) return <FormLoadError result={form} />;

  const [mayClose, publishGrant] = await Promise.all([
    mayCloseForm(form.value, access),
    access.checkPermission(Permissions.Forms.Publish),
  ]);
  return (
    <FormOverview
      form={form.value}
      mayClose={mayClose}
      mayPublish={publishGrant.success}
    />
  );
}

type OverviewProps = { form: Form; mayClose: boolean; mayPublish: boolean };

function FormOverview({ form, mayClose, mayPublish }: Readonly<OverviewProps>) {
  return (
    <div className="container py-6">
      <RefreshWhenRestored read={form} />
      <FormWorkspaceHeader
        title={form.name}
        description={form.description}
        actions={mayClose ? <CloseOrOpenForm form={form} /> : null}
      />
      <FormSummaryCards
        form={form}
        mayPublish={mayPublish}
        className="[--grid-card-min:260px]"
      />
    </div>
  );
}
