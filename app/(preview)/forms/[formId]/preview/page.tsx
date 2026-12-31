import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import {
  loadFormPreview,
  toPreviewVersion,
} from "@/features/forms/preview-form/server";
import { FormPreviewSurvey } from "@/features/forms/preview-form/survey";
import { EndatixApi } from "@/lib/endatix-api";
import type { SearchParamValue } from "@/lib/utils/next-utils";

type Props = {
  params: Promise<{ formId: string }>;
  searchParams: Promise<{ version?: SearchParamValue }>;
};

export default async function FormPreviewPage({
  params,
  searchParams,
}: Readonly<Props>) {
  const session = await auth();
  const { requireHubAccess } = await authorization(session);
  await requireHubAccess();

  const [{ formId }, { version }] = await Promise.all([params, searchParams]);
  const preview = await loadFormPreview(
    new EndatixApi(session?.accessToken),
    formId,
    toPreviewVersion(version),
  );

  if (preview.status === "unavailable")
    return (
      <p
        role="alert"
        style={{ margin: "3rem auto", maxWidth: "32rem", padding: "0 1rem" }}
      >
        {preview.message}
      </p>
    );

  return (
    <FormPreviewSurvey
      formId={formId}
      definition={preview.definition}
      theme={preview.theme}
      customQuestions={preview.customQuestions}
    />
  );
}
