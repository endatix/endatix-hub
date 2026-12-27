import { collectionDisposition } from "@/features/submissions/domain";
import { ApiResult, EndatixApi, type Submission } from "@/lib/endatix-api";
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

/** The definition a response was started with, while the response is open; a finished one adds nothing. */
export function startedDefinitionJson({
  collectionStatus,
  isComplete,
  formDefinition,
}: Submission): string | undefined {
  const isOpen = collectionDisposition(collectionStatus, isComplete === true) === "open";
  return isOpen ? formDefinition?.jsonData : undefined;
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

/**
 * Puts the active definition and its theme on an access that grants file view, when the gate runs
 * `withDefinition`, and next to it the definition the `resumed` submission was started with: its page
 * shows those questions under the current theme.
 */
export async function withActiveDefinition(
  context: FormStorageGateRunContext,
  access: FormStorageAccess,
  resumed?: Submission,
): Promise<FormStorageAccess> {
  if (!context.withDefinition || !access.canViewFiles) return access;
  const active = await loadActiveDefinition(access.formId, context.hubAccessToken);
  return {
    ...access,
    ...active,
    startedDefinitionJson: resumed && startedDefinitionJson(resumed),
  };
}
