import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useEditorDraft } from "../../edit-draft/draft-editor-context";
import { readEditorStatus } from "../../publish-form/publication.action";
import { Result } from "@/lib/result";

type Facts = Extract<Awaited<ReturnType<typeof readEditorStatus>>, {value: unknown}>["value"];
export type HeaderDraft = NonNullable<ReturnType<typeof useEditorDraft>>;
interface Observation { key: string; facts?: Facts; error?: string }
function observeResult(result: Awaited<ReturnType<typeof readEditorStatus>>, key: string): Observation {
  return Result.isSuccess(result) ? {key, facts: result.value} : {key, error: result.message};
}
const HeaderStatus = createContext<{observation?: Observation; refresh(): void}>({refresh() {}});
export const useHeaderStatus = () => useContext(HeaderStatus);

export function HeaderStatusProvider({children}: Readonly<{children: ReactNode}>) {
  const draft = useEditorDraft();
  if (!draft) return children;
  return <DraftHeaderStatus draft={draft}>{children}</DraftHeaderStatus>;
}

export function DraftHeaderStatus({draft, children}: Readonly<{draft: HeaderDraft; children: ReactNode}>) {
  const {attention, refresh} = useRefresh();
  const observation = useObservation(draft, attention);
  const value = useMemo(() => ({observation, refresh}), [observation, refresh]);
  return <HeaderStatus.Provider value={value}>{children}</HeaderStatus.Provider>;
}

function useObservation(draft: HeaderDraft, attention: number) {
  const {formId, scope, controller, view: {head, status}} = draft;
  const {version, baselineToken, activeNumber, hasUnpublishedChanges} = head;
  const key = JSON.stringify([scope, version, baselineToken, activeNumber, hasUnpublishedChanges]);
  const [last, setLast] = useState<Observation>();
  const readable = status === "saved";
  useEffect(() => {
    if (!readable) return;
    let current = true;
    const record = (observation: Observation) => {
      if (!current) return;
      setLast(observation);
      if (observation.facts?.fresh) void controller.refreshPublishedHead(observation.facts.fresh);
    };
    const observed = {scope, version, baselineToken, activeNumber, hasUnpublishedChanges};
    void readEditorStatus(formId, observed).then(result => record(observeResult(result, key))).catch(() => record({key, error: "Could not load the draft details."}));
    return () => { current = false; };
  }, [readable, key, formId, scope, controller, version, baselineToken, activeNumber, hasUnpublishedChanges, attention]);
  return last?.key === key ? last : undefined;
}

function useRefresh() {
  const [attention, setAttention] = useState(0);
  const refresh = useCallback(() => setAttention(n => n + 1), []);
  return {attention,refresh};
}
