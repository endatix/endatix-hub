import { useId } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { changesLabel } from "../../ui/editor/publication-status";
import { useHeaderStatus, type HeaderDraft } from "../../ui/editor/header-status-context";
import { PublicationMenu } from "./publication-menu";

export interface TriggerProps { draft: HeaderDraft; reason: string; open(): void; pendingTheme?: boolean }

function PublishLabel({head, count}: Readonly<HeaderDraft["view"]>) {
  if (head.activeNumber == null) return <>Publish</>;
  if (head.hasUnpublishedChanges || count) return <>Publish <span aria-hidden className="size-[7px] rounded-full bg-primary-foreground/85 ring-2 ring-primary-foreground/25"/></>;
  return <><Check aria-hidden className="size-[15px] text-success"/>Published · v{head.activeNumber}</>;
}

export function PublishTrigger({draft, reason, open, pendingTheme}: Readonly<TriggerProps>) {
  const id = useId();
  const {observation, refresh} = useHeaderStatus();
  const {head, count} = draft.view;
  const published = head.activeNumber != null && !head.hasUnpublishedChanges && !count;
  const help = reason || changesLabel(head, observation?.facts?.diff?.changes.length);
  return <div className="inline-flex items-center">
    <TooltipProvider><Tooltip onOpenChange={visible => {if (visible) refresh();}}><TooltipTrigger asChild>
      <Button id={`publish-${draft.formId}`} variant={published ? "outline" : "default"} className="rounded-l-lg rounded-r-none border border-transparent px-3.5 has-[>svg]:px-3.5 focus-visible:z-10 data-[variant=outline]:border-border data-[variant=outline]:text-muted-foreground data-[variant=default]:aria-disabled:opacity-50" aria-describedby={id}
        aria-disabled={!!reason} onClick={() => {if (!reason) open();}}>
        <PublishLabel {...draft.view}/>
      </Button></TooltipTrigger><TooltipContent>{help}</TooltipContent></Tooltip></TooltipProvider>
    <span id={id} className="sr-only">{help}</span>
    <PublicationMenu draft={draft} reason={reason} publish={open} splitVariant={published ? "outline" : "default"} pendingTheme={pendingTheme}/>
  </div>;
}
