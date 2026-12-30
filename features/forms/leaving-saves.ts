/**
 * The saves of designers that closed and are still on their way, or got no answer and are not saved
 * yet, for a page that must not read from the server before them. Kept apart from the autosave, so such a page does not load it.
 */
const leaving = new Set<Promise<unknown>>();

export function addLeavingSave(save: Promise<unknown>) {
  leaving.add(save);
  const done = () => leaving.delete(save);
  void save.then(done, done);
}

/** Settles once every save that is leaving now has; `undefined` when none is. */
export function leavingSaves(): Promise<unknown> | undefined {
  return leaving.size > 0 ? Promise.allSettled(leaving) : undefined;
}
