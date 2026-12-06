import { useCallback, useId, useSyncExternalStore } from "react";
import type { FormDiagnosticsPlugin } from "../form-diagnostics-plugin";

type PluginProperty = "audienceCheck" | "stats" | "isPublic" | "requiresReCaptcha" | "formId" | "formName";

/** Reads a plugin value and re-renders when that property changes. */
export function usePluginValue<T>(model: FormDiagnosticsPlugin, property: PluginProperty, read: (model: FormDiagnosticsPlugin) => T) {
  const key = useId();
  const subscribe = useCallback((notify: () => void) => {
    model.registerPropertyChangedHandlers([property], notify, key);
    return () => model.unregisterPropertyChangedHandlers([property], key);
  }, [model, property, key]);
  const snapshot = () => read(model);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
