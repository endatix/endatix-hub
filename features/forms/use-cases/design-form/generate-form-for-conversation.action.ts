"use server";

import { authorization, Permissions } from "@/features/auth/authorization";
import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import { getSession } from "@/features/auth";
import { createForm } from "@/services/api";
import { z } from "zod";
import { describeCreatedForm, type CreatedForm } from "../../publish-form/server";

type GenerateFormResult = ApiResult<CreatedForm>;

const GenerateFormForConversationRequestSchema = z.object({
  formTitle: z.string().min(1, { error: "Form title is required" }),
  formDefinitionSchema: z.looseObject({}),
  conversationId: z.string(),
  agentId: z.string(),
  folderId: z.string().optional(),
});

type GenerateFormForConversationRequest = z.infer<
  typeof GenerateFormForConversationRequestSchema
>;

async function linkConversation(api:EndatixApi, formId:string, request:GenerateFormForConversationRequest) {
  const {agentId,conversationId,formTitle:title} = request;
  const linked = await api.conversations.partialUpdateConversation({agentId,conversationId,formId,title}).catch(() => undefined);
  if (linked?.success) return true;
  const latest = await api.conversations.getLatestConversation(formId).catch(() => undefined);
  return latest?.success && latest.data.conversationId === conversationId && latest.data.agentId === agentId;
}

export async function generateFormForConversationAction(
  request: GenerateFormForConversationRequest,
): Promise<GenerateFormResult | never> {
  const access = await authorization();
  await access.requireHubAccess();
  await access.requirePermission(Permissions.Forms.Create);

  const session = await getSession();
  const endatix = new EndatixApi(session);

  try {
    const validationResult =
      GenerateFormForConversationRequestSchema.safeParse(request);
    if (!validationResult.success) {
      return ApiResult.validationError(validationResult.error.message);
    }

    const settings = await endatix.tenant.getSettings();
    const requireFolder =
      settings.success && settings.data.requireFolderAssignment === true;
    const folderId = validationResult.data.folderId?.trim();

    if (requireFolder && (folderId === undefined || folderId.length === 0)) {
      return ApiResult.validationError(
        "A folder is required to create a form for this tenant.",
      );
    }

    const json = JSON.stringify(validationResult.data.formDefinitionSchema);
    const form = await createForm({
      name: validationResult.data.formTitle,
      isEnabled: false,
      formDefinitionJsonData: json,
      folderId: folderId && folderId.length > 0 ? folderId : undefined,
    });

    if (!form?.id || form.id.length === 0) {
      return ApiResult.serverError("Failed to create form");
    }

    if (!await linkConversation(endatix,form.id,validationResult.data))
      return ApiResult.success({ id: form.id, unlinkedThread: request.conversationId });
    return ApiResult.success(await describeCreatedForm(form, access, json));
  } catch (error) {
    console.error("Failed to create form", error);
    return ApiResult.serverError("Failed to create form");
  }
}
