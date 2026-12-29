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
  const savedAt = lastModifiedAt ? Date.parse(lastModifiedAt) : Number.NaN;
  return {
    version,
    lastModifiedBy,
    lastModifiedByName,
    isRecent: now - savedAt < STOPPED_AFTER_MS,
  };
}

/**
 * `"me"` is also a person in another tab. `"system"`: such as a snapshot of an idle draft. `"unknown"`:
 * the save names no local account, and this session has none either.
 */
export function savedBy(
  { lastModifiedBy }: Saved,
  myUserId: string | undefined,
): "me" | "other" | "system" | "unknown" {
  if (!lastModifiedBy) return "unknown";
  if (lastModifiedBy.kind !== "user") return "system";
  const userId = lastModifiedBy.userId ?? undefined;
  if (userId !== myUserId) return "other";
  return userId ? "me" : "unknown";
}

/** The name of someone else who is editing the draft; `undefined` when nobody else is. */
export function otherEditor(
  editor: DraftEditor,
  myUserId: string | undefined,
): string | undefined {
  const isOther = savedBy(editor, myUserId) === "other";
  if (!isOther || !editor.isRecent) return undefined;
  return editor.lastModifiedByName ?? UNNAMED;
}
