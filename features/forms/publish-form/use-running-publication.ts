"use client";

import { useCallback, useEffect, useRef } from "react";
import type { FormPublication } from "@/lib/endatix-api/forms/publication-types";
import { withBasePath } from "@/lib/hosting";

/** Looks for a publication of the form that is already running. `forget` drops an answer that comes too late. */
export function useRunningPublication(formId: string) {
  const reading = useRef<AbortController>(undefined);
  const forget = useCallback(() => reading.current?.abort(), []);
  useEffect(() => forget, [forget]);

  const find = useCallback(async (): Promise<FormPublication | null> => {
    forget();
    const { signal } = (reading.current = new AbortController());
    try {
      const response = await fetch(
        withBasePath(`/api/hub/v0/forms/${formId}/running-publication`),
        { signal },
      );
      const running = response.ok ? await response.json() : null;
      return signal.aborted ? null : running;
    } catch {
      return null;
    }
  }, [formId, forget]);
  return { find, forget };
}
