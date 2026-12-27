export type StarterTemplateId =
  | "customer-feedback"
  | "event-registration"
  | "contact-request"
  | "employee-survey";

export interface StarterTemplate {
  id: StarterTemplateId;
  /** Also the name of the form made from it. */
  name: string;
  /** For the author who picks one. It never goes into the form. */
  description: string;
}

/**
 * The starters every organization gets, in display order. They are not stored as form templates,
 * so the Templates page does not list them. `load-starter-survey.server.ts` holds their surveys.
 */
export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  {
    id: "customer-feedback",
    name: "Customer feedback",
    description: "Find out how it went and what to improve.",
  },
  {
    id: "event-registration",
    name: "Event registration",
    description: "See who is coming and what they need.",
  },
  {
    id: "contact-request",
    name: "Contact request",
    description: "Let people reach you with a question or an idea.",
  },
  {
    id: "employee-survey",
    name: "Employee survey",
    description:
      "Hear how work is going for your team. If the form asks people to sign in, it records who answered.",
  },
];
