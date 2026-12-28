import { vi } from "vitest";

/** Web Locks as a browser keeps them for a page; `closePage` lets go of all of them, as a crash does. */
export function stubWebLocks() {
  let held = new Set<string>();
  const request = async (
    name: string,
    _options: { ifAvailable: true },
    callback: (lock: object | null) => unknown,
  ) => {
    if (held.has(name)) return callback(null);
    const page = held.add(name);
    try {
      return await callback({ name });
    } finally {
      page.delete(name);
    }
  };
  vi.stubGlobal("navigator", { onLine: true, locks: { request } });
  return {
    closePage() {
      held = new Set();
    },
  };
}
