import { useEffect, useEffectEvent, useState } from "react";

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
  // Not a dependency: a caller may pass a new callback on every render, and only `attempt` tries again.
  const fail = useEffectEvent(() => onFail?.());
  useEffect(() => {
    if (loaded) return;
    let isGone = false;
    void load().then(
      (module) => {
        if (!isGone) setLoaded({ module });
      },
      () => {
        if (!isGone) fail();
      },
    );
    return () => {
      isGone = true;
    };
  }, [load, attempt, loaded]);
  return loaded?.module;
}
