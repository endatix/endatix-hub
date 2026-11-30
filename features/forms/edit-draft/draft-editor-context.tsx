"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { DraftAutosave, type DraftView } from "@/lib/survey-features/draft-autosave/controller";
import { openDraftStore } from "@/lib/survey-features/draft-autosave/idb-draft-store";
import type { FormDraft } from "@/lib/endatix-api/forms/types";
import { saveDraftAction } from "./save-draft.action";
import { ConflictReview } from "./conflict-review";
import { losesNumberPrecision } from "@/lib/survey-features/json-editor/number-precision";
import { downloadText } from "@/lib/utils/files-download";
import { Button } from "@/components/ui/button";

interface EditorSession { formId: string; scope:string; controller: DraftAutosave; view: DraftView; canPublish: boolean; creator: SurveyCreatorModel | null; setCreator(model:SurveyCreatorModel | null):void }
const DraftContext = createContext<EditorSession | null>(null);
export const LegacyScope = createContext("");
export const useEditorDraft = () => useContext(DraftContext);

interface Source { formId: string; scope: string; head: FormDraft; userId: string }
interface Props extends Source { canPublish: boolean; children(document: object): ReactNode }
interface Bindings {
  change(view: DraftView): void;
  load(document: string, mode?: "refresh"): void;
  ready(controller: DraftAutosave): void;
}

async function mountEditor(source: Source, bindings: Bindings, signal: AbortSignal) {
  const { scope, formId, head } = source;
  const store = await openDraftStore(scope, head, signal);
  if (signal.aborted) return store.release();
  const controller = new DraftAutosave(store.queue ?? DraftAutosave.empty(head), {
    ...store, ...bindings, online: () => navigator.onLine,
    send: request => saveDraftAction(formId, scope, request),
  });
  const resume = () => void controller.resume();
  for (const event of ["online", "offline", "focus"]) window.addEventListener(event, resume, { signal });
  signal.addEventListener("abort", () => void controller.close().finally(store.release), { once: true });
  controller.open(head);
  bindings.ready(controller);
}

function useSession(source: Source, load: Bindings["load"]) {
  const [view, setView] = useState<DraftView>();
  const [controller, setController] = useState<DraftAutosave>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    void mountEditor(source, { change: setView, load, ready: setController }, abort.signal).catch(() => {
      if (!abort.signal.aborted) setError(true);
    });
    return () => abort.abort();
  }, [source, load]);
  return { view, controller, error };
}

function LastSaver({ source, view }: Readonly<{ source: Source; view: DraftView }>) {
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => { if (view.count) setDismissed(true); }, [view.count]);
  const saver = source.head.lastModifiedBy?.userId;
  if (dismissed || !saver || saver === source.userId) return null;
  const at = source.head.lastModifiedAt;
  return <div className="flex items-center gap-2 px-4 text-sm">
    Last saved by user {saver}{at && `, ${new Date(at).toLocaleString()}`}.
    <button type="button" onClick={() => setDismissed(true)}>Dismiss</button>
  </div>;
}

function canvasSource(json: string) {
  return losesNumberPrecision(json) ? {raw: json} : {document: JSON.parse(json) as object};
}

function ExactSourceNotice({source}: Readonly<{source: string}>) {
  return <section role="alert" className="space-y-2 p-4">
    <p>This draft contains a number the designer cannot represent exactly. It has not been changed.
      Download the original JSON to keep the exact values.</p>
    <Button onClick={() => downloadText(source, "form-draft.json", "application/json")}>Download original JSON</Button>
  </section>;
}

export function DraftEditorProvider(props: Readonly<Props>) {
  const [creator,setCreator] = useState<SurveyCreatorModel | null>(null);
  // A refresh may return a newer head. An open editor reconciles it through If-Match.
  // The parent keys this provider by form and identity.
  const [source] = useState<Source>(() => ({ formId: props.formId, head: props.head, scope: props.scope, userId: props.userId }));
  const [canvas, setCanvas] = useState(() => ({ ...canvasSource(source.head.jsonData), revision: 0 }));
  const [load] = useState<Bindings["load"]>(() => (json:string,mode?:"refresh") => setCanvas(prior => ({ ...canvasSource(json), revision: mode === "refresh" ? prior.revision : prior.revision + 1 })));
  const { view, controller, error } = useSession(source, load);
  const session = useMemo(() => view && controller ? {
    view, controller, formId: source.formId, scope: source.scope, canPublish: props.canPublish, creator, setCreator,
  } : null, [view, controller, source, props.canPublish, creator]);
  if (error) return <p role="alert">Could not open the local draft. Reload to try again.</p>;
  if (!session) return <output className="block">Opening draft…</output>;
  return <DraftContext.Provider value={session}>
    <ConflictReview controller={session.controller} view={session.view} formId={source.formId} scope={source.scope}>
      <LastSaver source={source} view={session.view} />
      <div key={canvas.revision} className="contents">{canvas.raw !== undefined ? <ExactSourceNotice source={canvas.raw}/> : props.children(canvas.document)}</div>
    </ConflictReview>
  </DraftContext.Provider>;
}
