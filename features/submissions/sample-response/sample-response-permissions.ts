import { Permissions } from "@/features/auth/authorization";

/** What the API asks for: a response on behalf of someone, marked as a test. */
export const SAMPLE_PERMISSIONS = [
  Permissions.Access.Hub,
  Permissions.Submissions.CreateOnBehalf,
  Permissions.Forms.Test,
];
