import { useId } from "react";
import type { FormCheckFinding } from "@/lib/endatix-api/forms/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CircleCheck, LocateFixed } from "lucide-react";
import type { QuestionLink } from "../finding-question";
import { missingReviewToken } from "../finding-consent";
import { useReviewDisclosure } from "./review-disclosure";
import { authoredFindingLocation, findingDetail, groupFindings, possibleExportFormats, reviewHeading, type FindingGroup } from "../finding-groups";

interface Props {
  findings: FormCheckFinding[];
  reviewed: string[];
  newKeys: string[];
  checking: boolean;
  busy:boolean;
  document?:string;
  acknowledge(group: FindingGroup, checked: boolean): void;
  jumpTo: QuestionLink;
}

function groupQuestion(group: FindingGroup, jumpTo: QuestionLink) {
  for (const finding of group.members) {
    const jump = jumpTo(finding);
    if (jump) return jump;
  }
}

function FindingExplanation({group,id,document}: Readonly<{group:FindingGroup; id:string; document?:string}>) {
  const [first] = group.members;
  const possible = possibleExportFormats(group);
  const location = authoredFindingLocation(first,document);
  return <div id={id} className="space-y-1 border-t border-dashed pt-1.5 text-[13px] sm:col-span-2">
    <p>{first.code==="export/name-collision" ? "Rename the question before collecting responses, or change the export naming settings." : first.message}</p>
    {location && <p className="wrap-anywhere text-xs font-medium">{location}</p>}
    {possible.length>0 && <p className="text-xs text-muted-foreground">For {possible.join(", ")}, the clash depends on the first exported row.</p>}
    <MemberDetails group={group}/>
  </div>;
}

function FindingMember({finding}:Readonly<{finding:FormCheckFinding}>) {
  const label = findingDetail(finding);
  const path = Object.values(finding.path ?? {}).filter(Boolean).join(" · ");
  return <li><strong>{label}</strong>{label!==finding.message && <p>{finding.message}</p>}
    <small className="block wrap-anywhere font-mono">{finding.code} · {finding.key}{path && ` · ${path}`}</small></li>;
}

function MemberDetails({group}:Readonly<{group:FindingGroup}>) {
  const {open,toggle} = useReviewDisclosure(`members:${group.id}`);
  const id = useId();
  return <><button type="button" aria-expanded={open} aria-controls={open?id:undefined} onClick={toggle}
    className="rounded-sm text-xs text-primary underline underline-offset-2 focus-visible:outline-ring">Individual findings ({group.members.length})</button>
    {open && <ul id={id} className="space-y-2">{group.members.map(f=><FindingMember key={f.key} finding={f}/>)}</ul>}</>;
}

export function FindingCard({group, props, isNew}: Readonly<{group:FindingGroup; props:Pick<Props,"jumpTo" | "busy" | "document">; isNew?:boolean}>) {
  const {open:expanded,toggle} = useReviewDisclosure(group.id);
  const id = useId();
  const jump = groupQuestion(group, props.jumpTo);
  return <article data-blocking={group.blocking} className="grid items-start gap-x-3 gap-y-1.5 rounded-lg border-l-[3px] border-warning bg-content-canvas px-3 py-2.5 data-[blocking=true]:border-destructive sm:grid-cols-[minmax(0,1fr)_auto]">
    <div className="min-w-0 space-y-0.5"><strong className="text-[13px]">{group.title}</strong>
      {isNew && <span className="ml-1.5 rounded-full bg-primary/12 px-1.5 text-[10px] font-semibold text-primary">New</span>}
      {group.affects.length>0 && <p className="text-xs text-muted-foreground">{group.affects.length} export {group.affects.length===1?"format":"formats"} to review</p>}</div>
    <div className="flex shrink-0 flex-wrap gap-1">
      <Button variant="ghost" size="sm" aria-expanded={expanded} aria-controls={expanded ? id : undefined} onClick={toggle}>{expanded ? "Hide details" : "Review details"}</Button>
      {jump && <Button variant="outline" size="sm" disabled={props.busy} onClick={jump}><LocateFixed aria-hidden className="size-3.5"/>Go to question</Button>}
    </div>{expanded && <FindingExplanation group={group} id={id} document={props.document}/>}</article>;
}

function Consent({group,props,skip}: Readonly<{group:FindingGroup; props:Props; skip?:boolean}>) {
  const tokenMissing=group.members.some(f=>missingReviewToken(f));
  return <label className="mt-2 flex items-start gap-2 text-[13px]"><Checkbox disabled={props.busy || tokenMissing || (!!skip && props.checking)}
    checked={group.keys.every(key=>props.reviewed.includes(key))} onCheckedChange={v=>props.acknowledge(group,v===true)}/>
    {skip ? "Publish without the export-name check" : "I reviewed this warning and want to publish anyway"}</label>;
}

function optionalExportCheck(group: FindingGroup) {
  return group.members.every(f=>f.code==="export/check-incomplete" && f.requiresAck && !f.blocking);
}

export function CheckFindings(props: Props & {children:React.ReactNode}) {
  const groups = groupFindings(props.findings);
  const blocked = groups.some(g => g.blocking);
  const optional = blocked ? [] : groups.filter(group=>optionalExportCheck(group));
  const sections = ["Fix before publishing","Needs review","Information"].map(title =>
    [title, groups.filter(group => !optional.includes(group) && reviewHeading(group) === title)] as const);
  return <section aria-label="Checks" className="space-y-2.5">{!groups.length && !props.checking && <p role="status" className="flex items-center gap-2 rounded-lg border border-success-border bg-success-background px-3 py-2.5 font-medium"><CircleCheck aria-hidden className="size-4 text-success"/>No action needed</p>}
    {sections.map(([title,items]) => items.length>0 && <section key={title}><h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold">{title}<span className="rounded-full bg-muted px-1.5 text-xs">{items.length}</span></h3>
      <ul className="space-y-2">{items.map(group=><li key={group.id}><FindingCard group={group} props={props} isNew={group.keys.some(key=>props.newKeys.includes(key))}/>
        {!blocked && group.keys.length>0 && <Consent group={group} props={props}/>}</li>)}</ul></section>)}
    {props.children}
    {optional.map(group=><div key={group.id} className="rounded-lg border border-warning-border bg-warning-background px-3 py-2.5 text-[13px]">
      <p>The export-name check could not complete. It only warns, so you can publish without it, or run it again.</p>
      <p className="text-xs text-muted-foreground">{group.title}</p><Consent group={group} props={props} skip/></div>)}
  </section>;
}
