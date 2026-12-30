import { auth } from "@/auth";
import { NotFoundComponent } from "@/components/error-handling/not-found";
import { HubPageLoadError } from "@/components/error-handling/error-page";
import { Button } from "@/components/ui/button";
import { AssetStorageProvider } from "@/features/asset-storage/server";
import { authorization, Permissions } from "@/features/auth/authorization";
import type { FormDesignerWrapperProps } from "@/features/forms/ui/designer/form-designer-wrapper";
import { SharedDesigner } from "@/features/forms/share-designer/shared-designer";
import { lastEditor } from "@/features/forms/edit-draft/draft-editor";
import { getSurveyLicenseKey } from "@/features/config/server";
import { SurveyLicenseProvider } from "@/features/config/survey-license-provider";
import { DesignerRuntimeProvider } from "@/lib/designer-runtime";
import FormEditorLoader from "@/features/forms/ui/editor/form-editor-loader";
import { getAudienceVariablesAction } from "@/features/audience/get-audience-variables";
import {
  findParticipantsAction,
  getParticipantPresetAction,
} from "@/features/audience/find-participant";
import { declareAudienceVariableAction } from "@/features/audience/create-property";
import { saveTestParticipantsAction } from "@/features/audience/save-test-participants";
import {
  type DesignerAudienceRead,
  loadDesignerAudience,
} from "@/features/audience/server";
import { FormAssistantProvider } from "@/features/forms/use-cases/design-form/form-assistant.context";
import { getCurrentConversationUseCase } from "@/features/forms/use-cases/design-form/get-current-conversation.use-case";
import { aiFeaturesFlag } from "@/lib/feature-flags/flags";
import { getFormDesignReturn } from "@/features/forms/form-workspace";
import {
  editorScope,
  localUserId,
} from "@/features/forms/edit-draft/designer-access.server";
import { FormDraftChecks } from "@/features/forms/publish-form/draft-checks-provider";
import { readAssumeSession } from "@/features/platform-admin/assume-tenant/read-assume-session";
import { isNeverPublished } from "@/lib/forms/is-never-published";
import {
  firstSearchParam,
  type SearchParamValue,
} from "@/lib/utils/next-utils";
import { EndatixApi, type ApiResult } from "@/lib/endatix-api";
import { Result, toResult } from "@/lib/result";
import { Form } from "@/types";
import type { DesignerAudience } from "@/lib/personalization/authoring";
import Link from "next/link";
import { Suspense } from "react";

type Params = {
  params: Promise<{ formId: string }>;
  searchParams: Promise<{ from?: SearchParamValue }>;
};

function formNotFound() {
  return (
    <NotFoundComponent
      notFoundTitle="Form not found"
      notFoundSubtitle="We couldn't find that form."
      notFoundMessage="It may have been deleted, or the ID in the URL is wrong."
    >
      <Button asChild>
        <Link href="/forms">Back to forms</Link>
      </Button>
    </NotFoundComponent>
  );
}

export default async function FormDesignerPage({
  params,
  searchParams,
}: Readonly<Params>) {
  const session = await auth();
  const access = await authorization(session);
  const { requireHubAccess, checkPermission } = access;
  await requireHubAccess();

  const { formId } = await params;
  const scope = await editorScope(access, formId);
  if (!scope) {
    const unknown = Result.error("Could not check your account. Try again.");
    return Result.isError(unknown) && <HubPageLoadError result={unknown} />;
  }
  const aiFeaturesEnabled = await aiFeaturesFlag();
  const chatContextPromise = getCurrentConversationUseCase(formId, session);

  const api = new EndatixApi(session?.accessToken);
  const isAllowed = (permission: string) =>
    checkPermission(permission).then((result) => result.success);
  const [
    settingsRes,
    foldersRes,
    formResult,
    draftResult,
    audienceForDesign,
    canEdit,
    canCreate,
    canPublish,
  ] = await Promise.all([
    api.tenant.getSettings(),
    api.folders.list(),
    api.forms.get(formId).then((apiResult) =>
      toResult(apiResult, {
        fallbackMessage: "Failed to load form.",
        logMessage: "Failed to load form for design.",
        loggerName: "forms.design",
      }),
    ),
    api.forms.drafts.get(formId).then((apiResult) =>
      toResult(apiResult, {
        fallbackMessage: "Failed to load the form's draft.",
        logMessage: "Failed to load the form's draft for design.",
        loggerName: "forms.design",
      }),
    ),
    loadDesignerAudience({ api, formId, checkPermission }),
    isAllowed(Permissions.Forms.Edit),
    isAllowed(Permissions.Forms.Create),
    isAllowed(Permissions.Forms.Publish),
  ]);

  if (Result.isError(formResult)) {
    if (formResult.statusCode === 404) {
      return formNotFound();
    }

    return <HubPageLoadError result={formResult} />;
  }

  if (Result.isError(draftResult)) {
    return <HubPageLoadError result={draftResult} />;
  }

  const form: Form = formResult.value;
  const { requireFolderForNewForms, assignableFolders } = folderRules(
    settingsRes,
    foldersRes,
  );

  const designerState = designerScope(form, canEdit, canCreate);
  const props: FormDesignerWrapperProps = {
    formId: formId,
    scope,
    draft: draftResult.value,
    myUserId: await localUserId(access),
    canEdit,
    canPublish,
    // Support staff leave nothing of a customer's form on their device.
    mayKeepCopies: !readAssumeSession(session?.accessToken),
    formName: form.name,
    themeId: form.themeId ?? undefined,
    isPublic: form.isPublic,
    formIsEnabled: form.isEnabled,
    awaitsFirstPublish: isNeverPublished(form),
    audience: audienceForDesign && designerAudience(formId, audienceForDesign),
    designReturn: getFormDesignReturn(
      formId,
      firstSearchParam((await searchParams).from),
    ),
  };

  return (
    <div data-full-bleed className="h-dvh max-w-[100vw] overflow-hidden">
      <Suspense fallback={<FormEditorLoader />}>
        <SurveyLicenseProvider value={getSurveyLicenseKey()}>
          <DesignerRuntimeProvider key={formId} initialState={designerState}>
            <AssetStorageProvider>
              <FormAssistantProvider
                isAssistantEnabled={aiFeaturesEnabled}
                getConversationPromise={chatContextPromise}
                requireFolderForNewForms={requireFolderForNewForms}
                assignableFolders={assignableFolders}
              >
                <FormDraftChecks
                  key={formId}
                  formId={formId}
                  scope={scope}
                  allowed={canEdit}
                >
                  <SharedDesigner
                    key={formId}
                    {...props}
                    editor={lastEditor(draftResult.value, Date.now())}
                  />
                </FormDraftChecks>
              </FormAssistantProvider>
            </AssetStorageProvider>
          </DesignerRuntimeProvider>
        </SurveyLicenseProvider>
      </Suspense>
    </div>
  );
}

/** Whether new forms need a folder, and the folders the assistant may file a new form in. */
function folderRules(
  settings: ApiResult<{ requireFolderAssignment?: boolean }>,
  folders: ApiResult<{ id: string; name: string }[]>,
) {
  const requireFolderForNewForms =
    settings.success && settings.data.requireFolderAssignment === true;
  const assignableFolders =
    folders.success && folders.data.length > 0
      ? folders.data.map((f) => ({ id: f.id, name: f.name }))
      : [];
  return { requireFolderForNewForms, assignableFolders };
}

function designerScope(
  form: Form,
  canConvertImages: boolean,
  canCreate: boolean,
) {
  return {
    formId: form.id,
    formName: form.name,
    folderId: form.folderId,
    isPublic: form.isPublic,
    formIsEnabled: form.isEnabled,
    canConvertImages,
    canCreateListCopy: canCreate && canConvertImages,
  };
}

/** The variables read with the page, and the form's reads and writes behind Preview as. */
function designerAudience(
  formId: string,
  { variables, identifierKind }: DesignerAudienceRead,
): DesignerAudience {
  return {
    variables,
    refresh: getAudienceVariablesAction.bind(null, formId),
    testParticipants: identifierKind
      ? {
          identifierKind,
          save: saveTestParticipantsAction.bind(null, formId),
        }
      : undefined,
    addProperty: declareAudienceVariableAction.bind(null, formId),
    participants: {
      find: findParticipantsAction.bind(null, formId),
      preset: getParticipantPresetAction.bind(null, formId),
    },
  };
}
