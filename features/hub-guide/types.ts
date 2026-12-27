/** What the Hub remembers about the signed-in person, and what they may do. */
export interface HubGuide {
  /** The newest edition seen. 0: had an account before the first one. Null: a new person. */
  seenEdition: number | null;
  canEditForms: boolean;
}

/** The part of a release that decides who sees it. Its pages stay out of every page load. */
export interface ReleaseEdition {
  edition: number;
  /** May open by itself. */
  major: boolean;
}
