import { parseSurveyJson } from "@/lib/survey-js";
import { TelemetryLogger } from "@/features/telemetry";
import type { FormStorageAccess } from "../types";
import { collectAuthoredContentSources } from "./authored-content-sources";

const definitionLoadFailed = "Form definition could not be loaded";

/** The images a form definition's authored content references, or why the definition is unusable. */
export type AuthoredContentImages = Set<string> | typeof definitionLoadFailed;

type DefinitionAccess = Pick<FormStorageAccess, "formId" | "definitionJson" | "themeJson">;

/** The definition the gate selected; `null` when it is empty. Throws when there is none or it is not a JSON object. */
function readDefinition({ definitionJson: json }: DefinitionAccess): object | null {
  if (json === undefined) throw new Error("The gate selected no form definition");
  if (json !== null && typeof json === "object") throw json.loadError;
  if (!json) return null;
  const definition = parseSurveyJson(json);
  if (definition === null) throw new Error("Form definition is not a JSON object");
  return definition;
}

/** Collects the authored content links of the definition the gate selected; fails closed when it cannot be read. */
export function loadAuthoredContentImages(
  access: DefinitionAccess,
): AuthoredContentImages {
  try {
    const sources = collectAuthoredContentSources(readDefinition(access));
    const theme = parseSurveyJson(access.themeJson ?? undefined);
    collectAuthoredContentSources(theme).forEach((source) => sources.add(source));
    return sources;
  } catch (error) {
    TelemetryLogger.error(
      "Failed to load the form definition for authored content",
      error,
      { formId: access.formId },
      "asset-storage.read-urls",
    );
    return definitionLoadFailed;
  }
}

/**
 * Returns an error message unless the image appears in the authored content.
 * `canonicalUrl` is the requested URL when it is a canonical content image, else null.
 */
export function assertAuthoredContentImage(
  images: AuthoredContentImages,
  canonicalUrl: string | null,
): string | null {
  if (images === definitionLoadFailed) return definitionLoadFailed;
  return canonicalUrl !== null && images.has(canonicalUrl)
    ? null
    : "Image is not in the form definition";
}
