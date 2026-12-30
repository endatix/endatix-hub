import { unstable_isUnrecognizedActionError } from "next/navigation";

export const HUB_UPDATED =
  "The Hub was updated while this page was open. Reload the page to go on.";

/** Whether a server action failed because the server runs another build than this page: it always will. */
export function isHubUpdated(error: unknown): boolean {
  return unstable_isUnrecognizedActionError(error);
}
