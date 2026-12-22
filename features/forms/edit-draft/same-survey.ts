import { canonicalSurvey } from "@endatix/survey-journal/hash";

/** Whether two stored surveys have the same content, whatever the order of their keys. */
export function sameSurvey(left: string, right: string): boolean {
  try {
    return canonicalSurvey(left) === canonicalSurvey(right);
  } catch {
    return false;
  }
}
