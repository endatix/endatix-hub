import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import type { FormDefinition } from "@/types";
import type { FormStorageAccess } from "../../types";
import type { FormStorageGateRunContext } from "./gate-context";

type ActiveDefinitionFields = Pick<FormStorageAccess, "definitionJson" | "themeJson">;

/** The access result's definition and theme, from a definition the API returned. */
export function definitionFields(
  definition: Pick<FormDefinition, "jsonData" | "themeModel"> | null | undefined,
): ActiveDefinitionFields {
  return {
    definitionJson: definition?.jsonData ?? null,
    themeJson: definition?.themeModel ?? null,
  };
}

/** The active definition and its theme, read with the route's credential, for a strategy with no snapshot of its own; a failed read is kept, not thrown. */
export async function loadActiveDefinition(
  formId: string,
  hubAccessToken?: string,
): Promise<ActiveDefinitionFields> {
  const result = await new EndatixApi(hubAccessToken).forms.getActiveDefinition(formId);
  if (ApiResult.isError(result)) {
    return {
      definitionJson: {
        loadError: new Error(`Failed to fetch form definition for formId ${formId}`, {
          cause: result.error,
        }),
      },
    };
  }
  return definitionFields(result.data);
}

/** Puts the active definition and its theme on an access that grants file view, when the gate runs `withDefinition`. */
export async function withActiveDefinition(
  context: FormStorageGateRunContext,
  access: FormStorageAccess,
): Promise<FormStorageAccess> {
  if (!context.withDefinition || !access.canViewFiles) return access;
  return {
    ...access,
    ...(await loadActiveDefinition(access.formId, context.hubAccessToken)),
  };
}

/**
 * As `withActiveDefinition`, with the questions the submission was started with when the API returned
 * them: the page shows those, under the form's current theme.
 */
export async function withStartedDefinition(
  context: FormStorageGateRunContext,
  access: FormStorageAccess,
  started: Pick<FormDefinition, "jsonData"> | undefined,
): Promise<FormStorageAccess> {
  const active = await withActiveDefinition(context, access);
  return context.withDefinition && started?.jsonData
    ? { ...active, definitionJson: started.jsonData }
    : active;
}
