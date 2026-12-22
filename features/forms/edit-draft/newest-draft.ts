import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";

const saved = new Map<string, FormDraft>();

/** Keeps the draft as this tab last saved or read it, until the tab closes. */
export function rememberDraft(scope: string, draft: FormDraft) {
  saved.set(scope, draft);
}

/**
 * The draft to open. The browser's Back and Forward show a page as it was first read, so the
 * draft it carries can be older than what this tab has saved since.
 */
export function newestDraft(scope: string, page: FormDraft): FormDraft {
  const own = saved.get(scope);
  return own && BigInt(own.version) > BigInt(page.version) ? own : page;
}
