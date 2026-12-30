let openCreateFormSheet: (() => void) | undefined;
let openRequestedAt: number | undefined;

/** A request waits this long for a page to bring its sheet. Later, opening would surprise. */
const WAIT_MS = 10_000;

/** The header sheet registers this. Empty-state buttons call it. */
export function registerOpenCreateFormSheet(open: () => void): () => void {
  openCreateFormSheet = open;
  if (openRequestedAt !== undefined && Date.now() - openRequestedAt < WAIT_MS) {
    open();
  }
  openRequestedAt = undefined;

  return () => {
    if (openCreateFormSheet === open) {
      openCreateFormSheet = undefined;
    }
  };
}

/** False when this page has no sheet yet: the next one to register opens. */
export function requestCreateFormSheet(): boolean {
  openRequestedAt = openCreateFormSheet ? undefined : Date.now();
  openCreateFormSheet?.();
  return openRequestedAt === undefined;
}
