import "server-only";
import type { StarterTemplateId } from "./starter-templates";

const SURVEYS: Record<StarterTemplateId, () => Promise<{ default: object }>> = {
  "customer-feedback": () => import("./templates/customer-feedback.json"),
  "event-registration": () => import("./templates/event-registration.json"),
  "contact-request": () => import("./templates/contact-request.json"),
  "employee-survey": () => import("./templates/employee-survey.json"),
};

export async function loadStarterSurvey(
  id: StarterTemplateId,
): Promise<object> {
  return (await SURVEYS[id]()).default;
}
