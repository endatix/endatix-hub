"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { EndatixApi } from "@/lib/endatix-api";
import { Result, toResult } from "@/lib/result";
import { loadStarterSurvey } from "./load-starter-survey.server";
import { STARTER_TEMPLATES } from "./starter-templates";

interface CreateFormFromStarterRequest {
  starterId: string;
  folderId?: string;
}

/** Creates a form from a starter template and returns the new form's id. */
export async function createFormFromStarterAction({
  starterId,
  folderId,
}: CreateFormFromStarterRequest): Promise<Result<string>> {
  const api = await requireFormCreator();

  const starter = STARTER_TEMPLATES.find(({ id }) => id === starterId);
  if (!starter) {
    return Result.error("This starter template does not exist.");
  }
  return createForm(api, {
    name: starter.name,
    survey: await loadStarterSurvey(starter.id),
    folderId,
  });
}

/** Creates an empty form and returns its id. The author names it in the designer. */
export async function createBlankFormAction(): Promise<Result<string>> {
  const api = await requireFormCreator();
  return createForm(api, { name: "Untitled form", survey: {} });
}

/** Redirects anyone who may not create forms. */
async function requireFormCreator(): Promise<EndatixApi> {
  const session = await auth();
  const { requireHubAccess, requirePermission } = await authorization(session);
  await requireHubAccess();
  await requirePermission(Permissions.Forms.Create);
  return new EndatixApi(session?.accessToken);
}

async function createForm(
  api: EndatixApi,
  form: { name: string; survey: object; folderId?: string },
): Promise<Result<string>> {
  const result = toResult(
    await api.forms.create({
      name: form.name,
      isEnabled: true,
      formDefinitionJsonData: JSON.stringify(form.survey),
      folderId: form.folderId,
    }),
    {
      fallbackMessage: "Failed to create the form.",
      logMessage: "Failed to create a form from the first screen or a starter.",
      loggerName: "forms.starter-templates",
      mapData: (created) => created.id,
    },
  );
  if (Result.isSuccess(result)) {
    revalidatePath("/(main)/forms");
  }
  return result;
}
