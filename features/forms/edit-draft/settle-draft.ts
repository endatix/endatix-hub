import type { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";

const LEAVE_WAIT_MS = 5000;

/** Sends the queued edits, for at most five seconds; true when some have not reached the server. */
export async function settleDraft(
  controller: Pick<DraftAutosave, "flush" | "hasLocalWork">,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, LEAVE_WAIT_MS);
  });
  await Promise.race([controller.flush(), timeout]);
  clearTimeout(timer);
  return controller.hasLocalWork;
}
