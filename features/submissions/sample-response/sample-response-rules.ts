import { Permissions } from "@/features/auth/authorization/domain/permissions";

/** What the API asks for: a response on behalf of someone, marked as a test. */
export const SAMPLE_PERMISSIONS = [
  Permissions.Access.Hub,
  Permissions.Submissions.CreateOnBehalf,
  Permissions.Forms.Test,
];

export const SAMPLE_FAILED = "The sample response could not be added.";

export const FORM_TAKES_NO_RESPONSES =
  "This form is off, so it takes no responses.";
