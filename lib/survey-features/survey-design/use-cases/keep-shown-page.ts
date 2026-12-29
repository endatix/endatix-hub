/**
 * Next keeps the page's tree in each history entry. To restore one from before a refresh (a rename, a publish) it
 * reads the page from the server again, and loads it anew when that fails. A move between the tabs of the open
 * designer stays on the page on screen, so Next gets no tree there and keeps the one it shows.
 *
 * Relies on Next's `restore-reducer`; `keep-shown-page.test.ts` fails when an upgrade changes it.
 */
let openPath: string | undefined;

/** Called while a page's history entries are its own tabs. Returns what forgets the page. */
export function openShownPage(): () => void {
  const path = globalThis.window.location.pathname;
  openPath = path;
  return () => {
    if (openPath === path) openPath = undefined;
  };
}

/** Must hear `popstate` before Next does, so `instrumentation-client.ts` adds it. */
export function keepShownPageTree({ state }: PopStateEvent): void {
  if (globalThis.window.location.pathname !== openPath || !state) return;
  delete state.__PRIVATE_NEXTJS_INTERNALS_TREE;
}
