import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { PublishCheckList, type DiagnosticRow } from "@/lib/survey-features/form-diagnostics/ui/diagnostic-checks";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { usePollWhileVisible } from "@/lib/hooks/use-poll-while-visible";
import { useEditorDraft } from "../../edit-draft/draft-editor-context";
import { CheckRun, pendingCheck } from "../check-run";
import { publicationRows } from "../publication-rows";
import { useQuestionLink, type QuestionLink } from "../finding-question";
import { FindingCard } from "./check-findings";
import { readEditorCheck } from "../publication.action";
import { accessInterruption } from "../publication-interruption";
import { reviewHeading } from "../finding-groups";

type Draft = NonNullable<ReturnType<typeof useEditorDraft>>;
type ServerRow = ReturnType<typeof publicationRows>[number];
type Inputs = {draft: Draft; ready: boolean; rows: DiagnosticRow[]; deny(): void; canStart: boolean};

function useObservedCheck({draft, ready, deny}: Inputs) {
  const [state, setState] = useState(pendingCheck);
  const [restricted, setRestricted] = useState(false);
  const [run] = useState(() => {
    const {version, baselineToken} = draft.view.head;
    const source = {formId:draft.formId, observed:{version, baselineToken, scope:draft.scope}};
    return new CheckRun(source, {change: setState,
      stale:() => {setRestricted(true); setState({...pendingCheck, error:"The draft changed. Reopen the designer to review the current draft."});},
      denied:error => {
        if (!accessInterruption(error)) return false;
        deny();
        return true;
      },
    });
  });
  useCheckAttention(run, ready);
  usePollWhileVisible(state.id, () => run.observe(readEditorCheck), () => {});
  return {state, restricted, refresh:() => void run.begin(true)};
}

function useCheckAttention(run: CheckRun, ready: boolean) {
  useEffect(() => {
    const lifetime = new AbortController();
    const read = () => { if (ready && navigator.onLine) void run.observe(readEditorCheck); else run.offline(); };
    for (const event of ["online", "offline", "focus"]) window.addEventListener(event, read, {signal:lifetime.signal});
    run.onAnotherStart(read, lifetime.signal);
    read();
    return () => { lifetime.abort(); run.stop(); };
  }, [run, ready]);
}

function summary(rows: DiagnosticRow[]) {
  if (rows.some(row => row.status === "Checking…")) return "Checking…";
  if (rows.some(row => row.status === "Could not complete check")) return "Some checks could not complete";
  const count = rows.filter(row => row.status === "Needs review").length;
  if (count) return count === 1 ? "1 check needs review" : `${count} checks need review`;
  return rows.some(row => row.status === "Pending") ? "Publish checks are pending" : "No action needed";
}

function badge(row: ServerRow): DiagnosticRow["variant"] {
  if (row.blocking) return "destructive";
  if (row.status === "Checked") return "success";
  if (row.status === "Pending" || row.status === "Checking…") return "info";
  return "warning";
}

function serverRow(row: ServerRow, jumpTo: QuestionLink): DiagnosticRow {
  const findings = row.groups.length > 0 && <ul>{row.groups.map(group =>
    <li key={group.id}><span>{reviewHeading(group)}</span>
      <FindingCard group={group} props={{jumpTo,busy:false}}/>
    </li>)}</ul>;
  const detail = row.blocking ? `${row.detail} · Fix before publishing` : row.detail;
  return {label:row.label, kind:"Publish check", status:row.status, detail, variant:badge(row), findings};
}

function ObservedDiagnostics(inputs: Readonly<Inputs>) {
  const {draft, ready} = inputs;
  const {state, restricted, refresh} = useObservedCheck(inputs);
  const jumpTo = useQuestionLink(draft);
  const rows = [...inputs.rows, ...publicationRows(state).map(row => serverRow(row, jumpTo))];
  const online = navigator.onLine;
  return <div className="space-y-3">
    <div className="flex items-center justify-between gap-2">
      <output className="block">{summary(rows)}</output>
      {inputs.canStart && !restricted && <Button variant="outline" disabled={!ready || !online || state.status === "checking"}
        title={online ? undefined : "Reconnect to run the publish checks"} onClick={refresh}>Review again</Button>}
    </div>
    {state.status === "pending" && !state.error && <p>{pendingHint(online, inputs.canStart)}</p>}
    {state.error && <p role="alert">{state.error}</p>}
    <PublishCheckList rows={rows}/>
  </div>;
}

function pendingHint(online: boolean, canPublish: boolean) {
  if (!online) return "They run when you are back online.";
  return canPublish ? "They run when you publish, or press Review again." : "A publisher can run these checks.";
}

export function PublicationDiagnostics({rows}: Readonly<{rows: DiagnosticRow[]}>) {
  const draft = useEditorDraft();
  if (!draft) return null;
  return <EditorChecks key={JSON.stringify([draft.scope,draft.canPublish])} draft={draft} rows={rows}/>;
}

function EditorChecks({draft, rows}: Readonly<Pick<Inputs,"draft" | "rows">>) {
  const designer = useSurveyDesigner();
  const [denied, setDenied] = useState(false);
  const router = useRouter();
  const {status, head} = draft.view;
  const ready = status === "saved" && !designer.hasUnsavedChanges && !designer.hasJsonErrors;
  const key = JSON.stringify([draft.scope, head.version, head.baselineToken, ready, draft.canPublish]);
  const deny = () => {setDenied(true); router.refresh();};
  return <ObservedDiagnostics key={key} draft={draft} rows={rows} ready={ready} canStart={draft.canPublish && !denied} deny={deny}/>;
}
