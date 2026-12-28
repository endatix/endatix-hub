import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";

/** Surveys can be large, and only the last few pages of the history are worth it. */
const KEPT = 5;
const saved = new Map<string, FormDraft>();

/** Keeps the draft as this tab last saved or read it; an older one never replaces it. */
export function rememberDraft(scope: string, draft: FormDraft) {
  const newest = newestDraft(scope, draft);
  saved.delete(scope);
  saved.set(scope, newest);
  if (saved.size > KEPT) saved.delete(saved.keys().next().value!);
}

/**
 * The draft to open. The browser's Back and Forward show a page as it was first read, so the
 * draft it carries can be older than what this tab has saved since.
 */
export function newestDraft(scope: string, page: FormDraft): FormDraft {
  const own = saved.get(scope);
  return own && isNewer(own, page) ? own : page;
}

/** A publish does not change the draft's version, only the number that is live. */
function isNewer(own: FormDraft, page: FormDraft) {
  if (own.version !== page.version)
    return BigInt(own.version) > BigInt(page.version);
  return (own.activeNumber ?? 0) > (page.activeNumber ?? 0);
}
