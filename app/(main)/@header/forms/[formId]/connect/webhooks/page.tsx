import { FormPageHeaderSlot } from "@/features/forms/form-workspace/ui/form-page-header-slot";

export default async function ConnectHeader({
  params,
}: Readonly<{ params: Promise<{ formId: string }> }>) {
  const { formId } = await params;
  return <FormPageHeaderSlot formId={formId} active="connect" />;
}
