import "server-only";

import { type authorization, Permissions } from "@/features/auth/authorization";
import type { EndatixApi } from "@/lib/endatix-api";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { formPublishFlag } from "@/lib/feature-flags/form-publish";
import { Result, toResult } from "@/lib/result";
import { parseSurveyJson } from "@/lib/survey-js";
import { editorScope } from "./draft-access.server";

type Access = Awaited<ReturnType<typeof authorization>>;
type DesignedForm = { id: string; activeDefinitionId?: string | null };

export interface EditorDraft {
  formId: string;
  /** Tenant, user and form: who the edits kept in the browser belong to. */
  scope: string;
  head: FormDraft;
}

/** What the designer edits: the live definition saved by hand, or the draft saved as the author works. */
export type DesignerDocument = {
  formJson: object | null;
  draft?: EditorDraft;
};

const loggerName = "forms.design";

async function readDraft(
  api: EndatixApi,
  formId: string,
  access: Access,
): Promise<Result<DesignerDocument>> {
  await access.requirePermission(Permissions.Forms.Edit);
  const actor = await access.getAuthorizationData();
  if (!actor.success) return Result.error(actor.error.message);
  const scope = editorScope(actor.data, formId);
  return toResult(await api.forms.drafts.get(formId), {
    mapData: (head) => ({ formJson: null, draft: { formId, scope, head } }),
    fallbackMessage: "Failed to load the form draft.",
    logMessage: "Failed to load the form draft for design.",
    loggerName,
  });
}

/** The one place that picks between the draft and the live definition. */
export async function loadDesignerDocument(
  api: EndatixApi,
  form: DesignedForm,
  access: Access,
): Promise<Result<DesignerDocument>> {
  if (await formPublishFlag()) return readDraft(api, form.id, access);
  if (!form.activeDefinitionId) return Result.success({ formJson: null });
  // A stored definition that is not valid JSON must not take the whole route
  // segment into error.tsx - open the designer empty, as it did before.
  return toResult(await api.definitions.get(form.id, form.activeDefinitionId), {
    mapData: ({ jsonData }) => ({ formJson: parseSurveyJson(jsonData) }),
    fallbackMessage: "Failed to load form definition.",
    logMessage: "Failed to load form definition for design.",
    loggerName,
  });
}
