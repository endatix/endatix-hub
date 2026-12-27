import { reloadPage } from "@/lib/utils/reload-page";

const storageKey = (formId: string) => `endatix-response-reload:${formId}`;

/**
 * Loads the page again when it came empty although the browser's cookie holds a response: a link on
 * another site sends no cookie with the page, and another tab may have started the response meanwhile.
 * A save from the empty page would replace that response's answers.
 * @returns False when it already tried in this tab, or can't remember that it did: never a reload loop.
 */
export function loadHeldResponse(formId: string): boolean {
  try {
    if (sessionStorage.getItem(storageKey(formId))) return false;
    sessionStorage.setItem(storageKey(formId), "1");
  } catch {
    return false;
  }

  reloadPage();
  return true;
}

/** The page shows its response, so a later empty page may try again. */
export function heldResponseLoaded(formId: string): void {
  try {
    sessionStorage.removeItem(storageKey(formId));
  } catch {
    // Blocked storage never held the mark.
  }
}
