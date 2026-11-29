import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { usePollWhileVisible } from "@/lib/hooks/use-poll-while-visible";
import { PublicationFlow, type PublicationSession } from "./publication-flow";
import { refreshAfterPublication } from "./publication-run";
export type { PublicationSession } from "./publication-flow";

export function usePublication(session: PublicationSession) {
  const [flow] = useState(() => new PublicationFlow(session));
  const state = useSyncExternalStore(flow.subscribe, flow.snapshot, flow.snapshot);
  useLayoutEffect(() => flow.open(), [flow]);
  const pollAgain = usePollWhileVisible(state.watch, flow.read, flow.receive);
  usePollWhileVisible(state.check.id,flow.checks.read,flow.checks.receive);
  return {
    ...state, ...flow.actions, watching: !!state.watch, currentDraftVersion:flow.currentDraftVersion,
    retry: state.watch ? pollAgain : flow.actions.retry,
    locked: state.starting || !!state.watch || (refreshAfterPublication(state.publication) && (state.busy || !!state.error)),
  };
}
