"use client";

import { useCallback, useEffect, useRef } from "react";
import type { FormPublication } from "@/lib/endatix-api/forms/publication-types";
import { withBasePath } from "@/lib/hosting";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { ownerHeaders } from "../edit-draft/owner-headers";

/** Looks for a publication of the form that is already running. `forget` drops an answer that comes too late. */
export function useRunningPublication(owner: DesignerOwner) {
  const reading = useRef<AbortController>(undefined);
  const forget = useCallback(() => reading.current?.abort(), []);
  useEffect(() => forget, [forget]);

  const find = useCallback(async (): Promise<FormPublication | null> => {
    forget();
    const { signal } = (reading.current = new AbortController());
    try {
      const response = await fetch(
        withBasePath(`/api/hub/v0/forms/${owner.formId}/running-publication`),
        { headers: ownerHeaders(owner), signal },
      );
      const running = response.ok ? await response.json() : null;
      return signal.aborted ? null : running;
    } catch {
      return null;
    }
  }, [owner, forget]);
  return { find, forget };
}
