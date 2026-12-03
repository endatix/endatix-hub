import { getActiveFormDefinition } from "@/services/api";
import type { FormStorageAccess } from "../../types";
import type { FormStorageGateRunContext } from "./gate-context";

/** The active definition for a strategy that has no snapshot of its own; a failed read is kept, not thrown. */
export async function loadActiveDefinitionJson(
  formId: string,
): Promise<FormStorageAccess["definitionJson"]> {
  try {
    return (await getActiveFormDefinition(formId, true)).jsonData ?? null;
  } catch (loadError) {
    return { loadError };
  }
}

/** Puts the active definition on an access that grants file view, when the gate runs `withDefinition`. */
export async function withActiveDefinition(
  context: FormStorageGateRunContext,
  access: FormStorageAccess,
): Promise<FormStorageAccess> {
  if (!context.withDefinition || !access.canViewFiles) return access;
  return { ...access, definitionJson: await loadActiveDefinitionJson(access.formId) };
}
