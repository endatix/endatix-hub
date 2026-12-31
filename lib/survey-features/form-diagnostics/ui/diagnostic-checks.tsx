import { useState } from "react";
import { Activity, CheckCircle2, ChevronRight } from "lucide-react";
import type { AudienceCheck } from "../form-diagnostics-plugin";
import { formatBytes } from "@/lib/utils/formatters";
import { Badge } from "@/components/ui/badge";
import type { choiceListCheck } from "../diagnostic-recommendations";
import type { FormDiagnosticsStats } from "../form-diagnostics-logic";
import type { CheckRow, CheckStatus } from "../check-row";

const audienceLabels: Record<AudienceCheck, string> = {
  unavailable: "Not available", failed: "Could not complete check", checking: "Checking…", checked: "Checked",
};
export type { CheckStatus };
type Check = CheckRow;
/** The server's checks on the saved draft; absent outside the form designer. */
export type DraftCheckInputs = { rows: CheckRow[]; stale: boolean };
export type CheckInputs = { audienceFindings: number; stats: FormDiagnosticsStats; image: Check; audience: AudienceCheck; isPublic: boolean | undefined; requiresReCaptcha: boolean; bytes: number; pages: number; choices: ReturnType<typeof choiceListCheck> };
const audited = (flagged: boolean): CheckStatus => flagged ? "Needs review" : "OK";
function audienceStatus(findings: number, audience: AudienceCheck): CheckStatus {
  if (audience === "checking") return "Pending";
  if (audience !== "checked") return "Unavailable";
  return audited(findings > 0);
}
function checkRows({audienceFindings, stats: s, image, audience, isPublic, requiresReCaptcha, bytes, pages, choices}: CheckInputs): Check[] {
  return [
    ["Form definition size", formatBytes(bytes), audited(bytes > 1024 * 1024)],
    image,
    ["Questions", `${s.totalQuestions.toLocaleString()} on ${pages} pages`, audited(s.totalQuestions > 100)],
    ["Logic conditions", `${s.logicConditionsCount.toLocaleString()} · ${s.invisibleLogicItemsCount} invisible`, audited(s.logicConditionsCount > 50)],
    ["Choice lists", `${s.dropdownCount} dropdowns · largest dropdown ${s.maxDropdownChoicesCount} choices · ${s.totalChoicesJsonSize.toLocaleString()} inline characters (largest ${s.maxChoicesJsonSize.toLocaleString()})`, audited(choices.recommended)],
    ["File uploads", `${s.fileUploadCount} questions · ${s.fileUploadWithoutBlobCount} store answers inline`, audited(s.fileUploadWithoutBlobCount > 0)],
    ["Personalization", audienceLabels[audience], audienceStatus(audienceFindings, audience)],
    ["Form access", formAccessLabel(isPublic), "Setting"],
    ["reCAPTCHA", requiresReCaptcha ? "Enabled" : "Disabled", "Setting"],
  ];
}
const variants = { OK: "success", "Needs review": "warning", Unavailable: "secondary", Pending: "info", Setting: "outline" } as const;
/**
 * How many checks tried and gave no answer, for the headline. A draft check row that says "Unavailable"
 * tried; a settings row that says it does not apply or needs a permission is not counted.
 */
export const unrunChecks = ({ audience, imageFailed, draft }: { audience: AudienceCheck; imageFailed: boolean; draft?: DraftCheckInputs }) =>
  Number(audience === "failed") + Number(imageFailed) + (draft?.rows.filter(row => row[2] === "Unavailable").length ?? 0);

/** `healthy` comes from the Hub's own checks: a server result that arrives later never collapses the section. */
export function AllChecks({healthy, optional, draft, ...inputs}: Readonly<CheckInputs & {healthy: boolean; optional?: React.ReactNode; draft?: DraftCheckInputs}>) {
  const [choice, setChoice] = useState<boolean>();
  const rows = [...checkRows(inputs), ...(draft?.rows ?? [])];
  const open = choice ?? healthy;
  return <section className="rounded-lg border bg-card p-4">
    <button type="button" aria-expanded={open} onClick={() => setChoice(!open)} className="flex w-full flex-wrap items-center gap-2 text-left">
      <ChevronRight className={`size-4 ${open ? "rotate-90" : ""}`} aria-hidden="true" />
      <strong className="mr-auto">All checks and settings</strong>
      {(Object.keys(variants) as CheckStatus[]).map(status => {
        const total = rows.filter(row => row[2] === status).length;
        return total > 0 && <Badge key={status} variant={variants[status]}>{total} {status === "Setting" ? "settings" : status}</Badge>;
      })}
    </button>
    {open && <CheckList rows={rows} />}
    {draft?.stale && <p className={NOTE}>Publish checks reflect the last save.</p>}
    <div hidden={!open}>{optional}</div>
  </section>;
}

const NOTE = "mt-2 text-xs text-muted-foreground";

function CheckList({ rows }: Readonly<{ rows: Check[] }>) {
  return <><dl className="mt-3 divide-y text-sm">{rows.map(([label,value,status]) =>
    <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <dt className="font-medium">{label}</dt><dd className="flex flex-wrap items-center gap-2 text-muted-foreground">{value}<Badge variant={variants[status]}>{status}</Badge></dd>
    </div>)}</dl><p className={NOTE}>Settings describe the configuration; they are not failures.</p></>;
}

const unrunTitle = (unrun: number) => `${unrun} ${unrun === 1 ? "check" : "checks"} could not run`;

function overviewTitle(actions: number, notice: string, unrun: number) {
  if (notice === "Conversion ready to save") return notice;
  if (!actions && unrun) return unrunTitle(unrun);
  if (!actions) return notice || "No action needed";
  return `${actions} ${actions === 1 ? "thing" : "things"} worth reviewing`;
}
/** What the headline has no room for: the notice it replaced, and the checks that did not run. */
function headlineNotes(status: string, actions: number, notice: string, unrun: number) {
  const isPending = unrun > 0 && notice.startsWith("Checking");
  const shown = actions > 0 || isPending ? notice : "";
  const skipped = actions > 0 && unrun > 0 ? unrunTitle(unrun) : "";
  return [shown === status ? "" : shown, skipped].filter(Boolean);
}
export function OverviewHeader({ actions, notice, unrun, bytes, questions }: Readonly<{
  actions: number; notice: string; unrun: number; bytes: number; questions: number;
}>) {
  const status = overviewTitle(actions, notice, unrun);
  const Icon = !actions && !notice && !unrun ? CheckCircle2 : Activity;
  return <header className="space-y-2 border-b pb-5">
    <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><Icon aria-hidden="true" className="size-4" /> Diagnostics</p>
    <h2 className="text-2xl font-semibold tracking-tight">{status}</h2>
    {headlineNotes(status, actions, notice, unrun).map((line) => <p key={line} className="text-sm">{line}</p>)}
    <p className="text-sm text-muted-foreground">{formatBytes(bytes)} definition · {questions} {questions === 1 ? "question" : "questions"}</p>
    <p className="text-xs text-muted-foreground">Checks cover size, questions, logic, choices, images, files, personalization and access. They do not certify performance or security.</p>
  </header>;
}

function formAccessLabel(isPublic?: boolean) {
  if (isPublic === undefined) return "Not available";
  return isPublic ? "Public" : "Private";
}
