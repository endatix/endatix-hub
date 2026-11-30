import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { DraftComparison } from "@/lib/endatix-api/forms/types";
import { surveyLocation } from "../survey-location";
import { groupBy } from "../group-by";
import { ChevronRight } from "lucide-react";
import { useId, useRef } from "react";
import { useComparisonTab, useReviewDisclosure } from "./review-disclosure";
import { JsonChanges } from "./json-changes";

function isNamedElement(value:unknown): value is {name:string;type:string} {
  return !!value && typeof value==="object" && "name" in value && typeof value.name==="string" && "type" in value && typeof value.type==="string";
}

function changeText(change:DraftComparison["changes"][number], location:string) {
  const node = change.kind==="removed" ? change.before : change.after;
  if (isNamedElement(node) && change.path.includes("/elements/")) {
    const verb = {removed:"Removed",added:"Added",moved:"Moved",changed:"Updated"}[change.kind];
    const kind = node.type==="panel"?"panel":"question";
    return `${verb} ${kind} “${location}” (${node.name})`;
  }
  if (change.path.endsWith("/title") && typeof change.before==="string" && typeof change.after==="string")
    return `Changed title from “${change.before}” to “${change.after}”`;
  return change.kind==="changed" && typeof node!=="object" ? `${location}: ${node}` : location;
}

function summaryGroups(diff: DraftComparison) {
  const before = JSON.parse(diff.publishedJson ?? "{}"), after = JSON.parse(diff.draftJson ?? "{}");
  const changes = diff.changes.map(change => {
    const document = change.kind === "removed" ? before : after;
    const [first, ...parts] = surveyLocation(document, change.path).labels;
    const page = change.path.startsWith("/pages/") ? first : "Form";
    const path = parts.join(" › ") || first || "Form";
    return {...change, page, text:changeText(change,path)};
  });
  return Object.fromEntries(groupBy(changes, row => row.page));
}

function Summary({diff}: Readonly<{diff: DraftComparison}>) {
  if (!diff.changes.length) return <p>No changes since v{diff.publishedNumber}.</p>;
  return <div className="space-y-2.5 rounded-lg border px-3 py-2.5">{Object.entries(summaryGroups(diff)).map(([page, rows]) =>
    <section key={page}><h4 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{page}</h4>
      {rows?.map(row => <p key={`${row.path}:${row.kind}`} className="mt-1.5 grid grid-cols-[72px_minmax(0,1fr)] items-baseline gap-2 text-[13px]">
        <span data-kind={row.kind} className="justify-self-start rounded-sm bg-muted px-1.5 py-px text-[11px] font-semibold text-muted-foreground capitalize data-[kind=added]:bg-success-background data-[kind=added]:text-success data-[kind=changed]:bg-info-background data-[kind=changed]:text-foreground">{row.kind}</span><span className="wrap-anywhere">{row.text}</span>
      </p>)}
    </section>)}
  </div>;
}

interface ReviewProps {
  diff: DraftComparison; note: string; onNote(note: string): void; readOnly?: boolean;
}

export function Comparison({diff, heading}: Readonly<{diff: DraftComparison; heading?: string}>) {
  const tab = useComparisonTab();
  return <Tabs defaultValue="summary" {...tab}><div className="flex flex-wrap items-center gap-2">
    {heading && <h3 className="font-medium">{heading}</h3>}
    <TabsList aria-label="Diff view" className="ml-auto flex-none p-0.5 group-data-[orientation=horizontal]/tabs:h-8 [&_button]:px-2.5 [&_button]:text-xs"><TabsTrigger value="summary">Summary</TabsTrigger><TabsTrigger value="json">JSON</TabsTrigger></TabsList>
    </div><TabsContent value="summary"><Summary diff={diff}/></TabsContent>
    <TabsContent value="json"><JsonChanges diff={diff}/></TabsContent>
  </Tabs>;
}

function PublishNote({note, onNote, readOnly}: Readonly<Pick<ReviewProps, "note" | "onNote" | "readOnly">>) {
  const {open,toggle} = useReviewDisclosure("note");
  const input = useRef<HTMLTextAreaElement>(null);
  if (!open && !note) return <button type="button" className="rounded-sm text-[13px] text-primary underline underline-offset-2 focus-visible:outline-ring" aria-expanded={false}
    onClick={()=>{toggle();requestAnimationFrame(()=>input.current?.focus({preventScroll:true}));}}>+ Add a note</button>;
  return <div className="space-y-2"><label className="font-medium" htmlFor="publication-note">Note (optional)</label>
    <Textarea ref={input} id="publication-note" value={note} maxLength={500} readOnly={readOnly} placeholder="What changed, in one line" onChange={e => onNote(e.target.value)}/>
    <div className="flex justify-between text-xs text-muted-foreground"><span>Shown in the form&apos;s history and sent to integrations with the publish event.</span><span>{note.length} / 500</span></div>
  </div>;
}

export function PublicationReview(props: Readonly<ReviewProps>) {
  const {diff} = props;
  const {open,toggle} = useReviewDisclosure("changes");
  const id = useId();
  return <div className="space-y-3.5 text-sm">{diff.publishedNumber === null ? <section className="rounded-lg border px-3 py-2.5"><h3 className="text-[13px] font-semibold">First version</h3><p className="text-xs text-muted-foreground">There is no published version to compare yet.</p></section> :
    <section className="space-y-2"><button type="button" aria-expanded={open} aria-controls={id} onClick={toggle} className="group flex w-full items-center gap-2 rounded-lg border px-3 py-2.5 text-[13px] font-semibold hover:bg-accent focus-visible:outline-ring">
      <ChevronRight aria-hidden className="size-3.5 shrink-0 group-aria-expanded:rotate-90"/>What changed since v{diff.publishedNumber}
      <span className="ml-auto whitespace-nowrap font-normal text-muted-foreground">{diff.changes.length} {diff.changes.length === 1 ? "change" : "changes"}</span></button>
      <div id={id} hidden={!open}>{open && <Comparison diff={diff}/>}</div></section>}
    <PublishNote {...props}/>
  </div>;
}
