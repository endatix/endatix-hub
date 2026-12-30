/** What the Hub remembers about the signed-in person, and what they may do. */
export interface HubGuide {
  /** The newest edition seen. 0: had an account before the first one. Null: a new person. */
  seenEdition: number | null;
  canEditForms: boolean;
  /** The first steps the person may do. Null when they put them away, or the API has none. */
  checklist: FirstStep[] | null;
  /** The checklist can be brought back: the API has it, and the person may do a step. */
  canGetStarted: boolean;
}

/** Null: this session has no guide. Undefined: it could not be read, so what is known stays. */
export type HubGuideRead = HubGuide | null | undefined;

/** In the order a person does them. */
export const FIRST_STEPS = [
  "CreateForm",
  "PublishForm",
  "AddResponse",
  "InviteTeammate",
] as const;

export interface FirstStep {
  step: (typeof FIRST_STEPS)[number];
  done: boolean;
  /** Where to add a sample response. Missing when no published form is open. */
  formId?: string;
}

/** The part of a release that decides who sees it. Its pages stay out of every page load. */
export interface ReleaseEdition {
  edition: number;
  /** May open by itself. */
  major: boolean;
}
