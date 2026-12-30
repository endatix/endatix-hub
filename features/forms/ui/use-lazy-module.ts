import { useEffect, useState } from "react";

/**
 * A module outside the route's first chunk, fetched once the caller shows. A failed fetch is tried
 * again when `attempt` changes, where `lazy()` would keep the failure.
 */
export function useLazyModule<TModule>(
  load: () => Promise<TModule>,
  attempt: unknown,
  onFail?: () => void,
) {
  const [loaded, setLoaded] = useState<{ module: TModule }>();
  useEffect(() => {
    if (loaded) return;
    let isGone = false;
    void load().then(
      (module) => {
        if (!isGone) setLoaded({ module });
      },
      () => {
        if (!isGone) onFail?.();
      },
    );
    return () => {
      isGone = true;
    };
  }, [load, attempt, loaded, onFail]);
  return loaded?.module;
}
