import { getActiveFormDefinition } from "@/services/api";
import type { FormStorageAccess } from "../../types";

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
