import { auth } from "@/auth";
import { AssetStorageProvider } from "@/features/asset-storage/server";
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

function Unavailable({ message }: Readonly<{ message: string }>) {
  return (
    <p
      role="alert"
      style={{
        margin: "4rem auto",
        maxWidth: "28rem",
        padding: "0 1rem",
        textAlign: "center",
        fontFamily: "system-ui, sans-serif",
        lineHeight: 1.6,
      }}
    >
      {message}
    </p>
  );
}

/** Turns away anyone but signed-in staff, then reads the form as that person. */
async function loadForStaff({ params, searchParams }: Readonly<Props>) {
  const session = await auth();
  const { requireHubAccess } = await authorization(session);
  await requireHubAccess();
  const [{ formId }, { version }] = await Promise.all([params, searchParams]);
  const preview = await loadFormPreview(
    new EndatixApi(session?.accessToken),
    formId,
    toPreviewVersion(version),
  );
  return { formId, preview };
}

/**
 * The page the Preview dialog frames. It lives under `/share` for the respondent's look, but it is
 * for signed-in staff only. It adds no root layout, which would split the designer's chunks.
 */
export default async function FormPreviewPage(props: Readonly<Props>) {
  const { formId, preview } = await loadForStaff(props);

  if (preview.status === "unavailable")
    return <Unavailable message={preview.message} />;

  return (
    <AssetStorageProvider>
      {/* The theme's background runs to the edge of the frame, as on the shared form. */}
      <style>{"body { margin: 0; }"}</style>
      <FormPreviewSurvey
        formId={formId}
        definition={preview.definition}
        theme={preview.theme}
        customQuestions={preview.customQuestions}
      />
    </AssetStorageProvider>
  );
}
