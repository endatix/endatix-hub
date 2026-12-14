import { useCallback, useEffect, useRef } from "react";

/**
 * Keeps a cleanup that an async setup returns and runs it when the component unmounts. A
 * cleanup that arrives after unmount runs at once, so a late setup leaves nothing bound.
 *
 * @returns `keep(cleanup)`, which replaces any cleanup kept before without running it
 */
export function useUnmountCleanup(): (cleanup: () => void) => void {
  const mounted = useRef(false);
  const kept = useRef<(() => void) | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      kept.current?.();
      kept.current = null;
    };
  }, []);

  return useCallback((cleanup: () => void) => {
    if (mounted.current) kept.current = cleanup;
    else cleanup();
  }, []);
}
