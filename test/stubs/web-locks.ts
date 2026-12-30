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
  const query = async () => ({ held: [...held].map((name) => ({ name })) });
  const locks = { request, query };
  // jsdom's own getters only work on its own object.
  const withLocks = new Proxy(navigator, {
    get: (own, key) =>
      key === "locks" ? locks : Reflect.get(own, key, own),
  });
  vi.stubGlobal("navigator", withLocks);
  return {
    closePage() {
      held = new Set();
    },
  };
}
