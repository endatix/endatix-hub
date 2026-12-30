"use client";

import { useState } from "react";
import type { PublicationFinding } from "@/lib/endatix-api/forms/publication-types";
import { groupFindings } from "../finding-groups";

/** What the author accepted of these findings; other findings start without a yes. */
export function useAcceptance(findings: PublicationFinding[]) {
  const [state, setState] = useState({ findings, ids: new Set<string>() });
  const accepted: ReadonlySet<string> =
    state.findings === findings ? state.ids : new Set();
  const groups = groupFindings(findings);
  const blocking = groups.filter(({ isBlocking }) => isBlocking);
  const warnings = groups.filter(({ isBlocking }) => !isBlocking);
  const accept = (id: string, isAccepted: boolean) => {
    const ids = new Set(accepted);
    if (isAccepted) ids.add(id);
    else ids.delete(id);
    setState({ findings, ids });
  };
  return {
    blocking,
    warnings,
    accepted,
    accept,
    isAllAccepted:
      blocking.length === 0 && warnings.every(({ id }) => accepted.has(id)),
  };
}

export type Acceptance = ReturnType<typeof useAcceptance>;
