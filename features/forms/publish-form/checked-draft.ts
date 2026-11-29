import type { FormCheckFinding } from "@/lib/endatix-api/forms/types";
import type { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";
import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";

/** Local checks may await the designer while editing and autosave continue. */
export async function checkedDraft(
  controller: DraftAutosave,
  check: (json:string) => Promise<FormCheckFinding[]>,
  canvasDirty: () => boolean,
) {
  await controller.flush();
  if (!controller.isSaved) return {notice:"Publishing waits until your changes reach the server."} as const;
  const head = controller.savedHead;
  const local = await check(head.jsonData);
  if (canvasDirty() || !controller.isSaved || !sameObservation(controller.savedHead, head))
    return {notice:"The draft changed during Checks. Wait for it to save, then publish again."} as const;
  const current = controller.savedHead;
  if (current.activeNumber != null && !current.hasUnpublishedChanges)
    return {notice:`No changes since v${current.activeNumber}.`} as const;
  return {snapshot:{head:current, local}} as const;
}
