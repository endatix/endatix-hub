import { vi } from "vitest";

/**
 * Gives `URL.createObjectURL` a `blob:` URL without reading the Blob. Vitest 5.1.2's
 * jsdom shim reads the bytes through jsdom internals that jsdom 31.3 moved, and throws
 * "Vitest cannot read the bytes of a jsdom Blob". Call it in `beforeEach`:
 * `restoreMocks` puts the shim back after every test.
 */
export function stubObjectUrl(): void {
  let next = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:stub-${++next}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
}
