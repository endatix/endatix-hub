import { parseSurveyJson } from "@/lib/survey-js";
import { TelemetryLogger } from "@/features/telemetry";
import type { FormStorageAccess } from "../types";
import { collectAuthoredContentSources } from "./authored-content-sources";

const definitionLoadFailed = "Form definition could not be loaded";

/** The content objects (`contentObjectKey`) a form definition's authored content references, or why the definition is unusable. */
export type AuthoredContentImages = Set<string> | typeof definitionLoadFailed;

type DefinitionAccess = Pick<
  FormStorageAccess,
  "formId" | "definitionJson" | "startedDefinitionJson" | "themeJson"
>;

/** The definition the gate selected; `null` when it is empty. Throws when there is none or it is not a JSON object. */
function readDefinition({ definitionJson: json }: DefinitionAccess): object | null {
  if (json === undefined) throw new Error("The gate selected no form definition");
  if (json !== null && typeof json === "object") throw json.loadError;
  if (!json) return null;
  const definition = parseSurveyJson(json);
  if (definition === null) throw new Error("Form definition is not a JSON object");
  return definition;
}

/** The content object a link names (a stable key), or null when it names none. */
export type ContentObjectKeyOf = (source: string) => string | null;

/** The content objects the given definitions and themes reference. */
export function authoredContentKeys(
  documents: unknown[],
  keyOf: ContentObjectKeyOf,
): Set<string> {
  const sources = documents.flatMap((document) => [...collectAuthoredContentSources(document)]);
  const keys = sources.map((source) => keyOf(source));
  return new Set(keys.filter((key) => key !== null));
}

/** Collects the content objects referenced by the definition the gate selected and by the started version; fails closed when it cannot be read. */
export function loadAuthoredContentImages(
  access: DefinitionAccess,
  keyOf: ContentObjectKeyOf,
): AuthoredContentImages {
  try {
    const theme = parseSurveyJson(access.themeJson ?? undefined);
    const started = parseSurveyJson(access.startedDefinitionJson);
    return authoredContentKeys([readDefinition(access), started, theme], keyOf);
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
 * Returns an error message unless the requested object appears in the authored content.
 * `objectKey` is the requested URL's key (the same `ContentObjectKeyOf`), null when it names no content object.
 */
export function assertAuthoredContentImage(
  images: AuthoredContentImages,
  objectKey: string | null,
): string | null {
  if (images === definitionLoadFailed) return definitionLoadFailed;
  return objectKey !== null && images.has(objectKey)
    ? null
    : "Image is not in the form definition";
}
