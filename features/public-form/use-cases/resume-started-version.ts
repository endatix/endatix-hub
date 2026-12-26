import type { Submission } from "@/lib/endatix-api";
import type { ActiveDefinition, FormDefinition } from "@/types";

type ResumedPage = {
  activeDefinition: ActiveDefinition;
  submission: Submission | undefined;
};

/**
 * The questions the submission was started with, under the form's current settings (theme, custom
 * questions, reCAPTCHA), which the submission's own definition leaves empty. Without one, the live
 * definition stays: a new respondent, or a private form's definition the API withheld.
 */
export function resumeStartedVersion(
  activeDefinition: ActiveDefinition,
  resumed: Submission | undefined,
): ResumedPage {
  if (!resumed?.formDefinition?.jsonData) {
    return { activeDefinition, submission: resumed };
  }

  const { formDefinition, ...submission } = resumed;
  return {
    activeDefinition: { ...activeDefinition, ...versionFields(formDefinition) },
    submission,
  };
}

function versionFields(definition: FormDefinition) {
  const { id, isDraft, jsonData, createdAt, modifiedAt } = definition;
  return { id, isDraft, jsonData, createdAt, modifiedAt };
}
