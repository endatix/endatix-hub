import { ApiResult, EndatixApi } from "@/lib/endatix-api";
import type { FormStorageAccess } from "../../types";
import type { FormStorageGateRunContext } from "./gate-context";

/** The active definition read with the route's credential, for a strategy with no snapshot of its own; a failed read is kept, not thrown. */
export async function loadActiveDefinitionJson(
  formId: string,
  hubAccessToken?: string,
): Promise<FormStorageAccess["definitionJson"]> {
  const result = await new EndatixApi(hubAccessToken).forms.getActiveDefinition(formId);
  if (ApiResult.isError(result)) {
    return {
      loadError: new Error(`Failed to fetch form definition for formId ${formId}`, {
        cause: result.error,
      }),
    };
  }
  return result.data?.jsonData ?? null;
}

/** Puts the active definition on an access that grants file view, when the gate runs `withDefinition`. */
export async function withActiveDefinition(
  context: FormStorageGateRunContext,
  access: FormStorageAccess,
): Promise<FormStorageAccess> {
  if (!context.withDefinition || !access.canViewFiles) return access;
  return {
    ...access,
    definitionJson: await loadActiveDefinitionJson(access.formId, context.hubAccessToken),
  };
}
