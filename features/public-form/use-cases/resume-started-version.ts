import type { Submission } from "@/lib/endatix-api";
import type { ActiveDefinition } from "@/types";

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
  const { id, isDraft, jsonData, createdAt, modifiedAt } = formDefinition;
  return {
    activeDefinition: {
      ...activeDefinition,
      id,
      isDraft,
      jsonData,
      createdAt,
      modifiedAt,
    },
    submission,
  };
}
