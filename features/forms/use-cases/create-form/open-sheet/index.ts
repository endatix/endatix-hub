let openCreateFormSheet: (() => void) | undefined;
let openRequestedBeforeReady = false;

/** The header sheet registers this. Empty-state buttons call it. */
export function registerOpenCreateFormSheet(open: () => void): () => void {
  openCreateFormSheet = open;
  if (openRequestedBeforeReady) {
    openRequestedBeforeReady = false;
    open();
  }

  return () => {
    if (openCreateFormSheet === open) {
      openCreateFormSheet = undefined;
    }
  };
}

/** False when this page has no sheet yet: the next one to register opens. */
export function requestCreateFormSheet(): boolean {
  openRequestedBeforeReady = !openCreateFormSheet;
  openCreateFormSheet?.();
  return !openRequestedBeforeReady;
}
