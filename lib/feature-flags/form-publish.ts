import { connection } from "next/server";
import { EnvironmentFlagFactory } from "./factories/environment-flag-factory";

const readDeployment = new EnvironmentFlagFactory().createFlag<boolean>({
  key: "form-publish",
  defaultValue: false,
});

/**
 * Whether the form designer autosaves to the draft (`FLAG_FORM_PUBLISH`). Read from the server
 * environment only: every editor of a deployment must write the same way, so a PostHog cohort or
 * outage must not change it. Keep it off in shared environments until sign-out clears the drafts
 * kept in the browser.
 */
export async function formPublishFlag(): Promise<boolean> {
  await connection();
  return readDeployment();
}
