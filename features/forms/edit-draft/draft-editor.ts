import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";

const STOPPED_AFTER_MS = 2 * 60_000;
export const UNNAMED = "Someone";

type Saved = Pick<FormDraft, "lastModifiedBy" | "lastModifiedByName">;

/** Who saved a form's draft last, and whether that is so recent that they are still editing it. */
export interface DraftEditor extends Saved {
  version: string;
  isRecent: boolean;
}

/** `now` is the server's time: the browser's clock can be wrong. */
export function lastEditor(draft: FormDraft, now: number): DraftEditor {
  const { version, lastModifiedBy, lastModifiedByName, lastModifiedAt } = draft;
  const savedAt = lastModifiedAt ? Date.parse(lastModifiedAt) : NaN;
  return {
    version,
    lastModifiedBy,
    lastModifiedByName,
    isRecent: now - savedAt < STOPPED_AFTER_MS,
  };
}

/** `"me"` is also a person in another tab. `"unknown"`: neither the save nor this session names a local account. */
export function savedBy(
  { lastModifiedBy }: Saved,
  myUserId: string | undefined,
): "me" | "other" | "unknown" {
  const userId = lastModifiedBy?.userId ?? undefined;
  if (userId !== myUserId) return "other";
  return userId ? "me" : "unknown";
}

/** The name of someone else who is editing the draft; `undefined` when nobody else is. */
export function otherEditor(
  editor: DraftEditor,
  myUserId: string | undefined,
): string | undefined {
  // The system saves too, such as a snapshot of an idle draft.
  if (!editor.isRecent || editor.lastModifiedBy?.kind !== "user")
    return undefined;
  if (savedBy(editor, myUserId) !== "other") return undefined;
  return editor.lastModifiedByName ?? UNNAMED;
}
