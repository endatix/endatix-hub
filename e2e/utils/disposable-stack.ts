/**
 * True on the throwaway stack the nightly e2e run starts (e2e/README.md, Nightly CI): a fresh
 * database with only the seeded sample forms and the e2e user, and no content storage. A spec
 * that cannot pass there yet is marked `test.fixme(onDisposableStack, reason)`, the reason naming
 * the issue that tracks it, so local runs against a developer's own stack still run it.
 */
export const onDisposableStack = process.env.E2E_DISPOSABLE_STACK === "1";
