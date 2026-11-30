import { useRef, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { VersionedDraftComparison } from "@/lib/endatix-api/forms/types";
import { useHeaderStatus, type HeaderDraft } from "../../ui/editor/header-status-context";
import { Comparison } from "./publication-review";

interface Props { draft: HeaderDraft; trigger: RefObject<HTMLButtonElement | null>; close(): void; publish?: () => void; reason: string }
function comparisonCount(diff?: VersionedDraftComparison) {
  return diff && `${diff.changes.length} ${diff.changes.length === 1 ? "change" : "changes"}`;
}

export function ViewChanges({draft, close, publish, reason, trigger}: Readonly<Props>) {
  const title = useRef<HTMLHeadingElement>(null);
  const {observation} = useHeaderStatus();
  const number = draft.view.head.activeNumber;
  const diff = observation?.facts?.diff;
  const count = comparisonCount(diff);
  return <Sheet open onOpenChange={open => { if (!open) close(); }}>
    <SheetContent className="w-full gap-0 px-0 sm:max-w-[560px]" onOpenAutoFocus={event => {event.preventDefault(); title.current?.focus();}}
      onCloseAutoFocus={event => {event.preventDefault(); trigger.current?.focus();}}>
      <SheetHeader><SheetTitle ref={title} tabIndex={-1}>Changes since v{number}</SheetTitle>
        <SheetDescription>{count && `${count} in the saved draft. `}Respondents still get v{number}.</SheetDescription></SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {diff ? <Comparison diff={diff} heading={count}/> : <output className="block">{comparisonMessage(observation, draft.view.status)}</output>}
      </div>
      <SheetFooter className="flex-row justify-end border-t"><Button variant="outline" onClick={close}>Close</Button>
        {publish && <Button disabled={!!reason || !diff} title={reason} onClick={publish}>Publish…</Button>}</SheetFooter>
    </SheetContent></Sheet>;
}

function comparisonMessage(observation: ReturnType<typeof useHeaderStatus>["observation"], status: HeaderDraft["view"]["status"]) {
  if (status !== "saved") return "The saved comparison is unavailable until the draft is back online and saved.";
  if (!observation) return "Loading changes…";
  return observation.error ?? "Could not verify the comparison for this draft. Reopen the designer to see the latest changes.";
}
