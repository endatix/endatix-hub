import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { usePollWhileVisible } from "@/lib/hooks/use-poll-while-visible";
import { isFormVersion } from "@/lib/utils/type-validators";
import { readFirstPublication, type CreatedDraft, type FirstPublication } from "../first-publication";
import type { PublicationSession } from "../publication-flow";
import { toast } from "@/components/ui/toast";
import { Sheet, SheetContent, SheetTitle, SheetHeader, SheetDescription } from "@/components/ui/sheet";

export type FirstReview = NonNullable<PublicationSession["firstReview"]>;

export function useFirstPublicationReceipt() {
  const params = useSearchParams();
  const operationId = params.get("publication");
  const version = params.get("createdVersion");
  if (!isFormVersion(version) || version.startsWith("0")) return null;
  return { operationId, version };
}

export function dismissReceipt() {
  const url = new URL(window.location.href);
  url.searchParams.delete("publication");
  url.searchParams.delete("createdVersion");
  window.history.replaceState(null, "", url);
}

interface Props {
  open: boolean;
  created: CreatedDraft;
  operationId: string | null;
  savedVersion: string;
  disabled: boolean;
  review(request: FirstReview): Promise<void>;
  refresh(): Promise<void>;
}

function useFirstPublicationStatus({created, operationId, refresh, open}: Props) {
  const [status, setStatus] = useState<FirstPublication>(operationId ? { kind: "watch", operationId } :
    {kind:"review", message:"Review the findings before publishing.", findings:[]});
  const pin = useRef<string | null>(null);
  const read = () => operationId ? readFirstPublication(created, operationId, pin) : Promise.resolve(status);
  const watching = status.kind === "watch";
  const receive = (next: FirstPublication) => {
    setStatus(next);
    if (next.kind === "live") void refresh().catch(() => {});
  };
  usePollWhileVisible(watching && open ? operationId : null, read, receive);
  return { status, retry: () => operationId && setStatus({kind:"watch",operationId}) };
}

function settled(next: FirstPublication) {
  if (next.kind !== "watch") {
    dismissReceipt();
    toast.info(next.message);
    return;
  }
  const url = new URL(window.location.href);
  url.searchParams.set("publication", next.operationId);
  window.history.replaceState(null, "", url);
}

export function FirstPublicationNotice(props: Readonly<Props>) {
  const [visible,setVisible] = useState(true);
  const { created, savedVersion, disabled, review } = props;
  const { status, retry } = useFirstPublicationStatus(props);
  const version = created.observation.version;
  return <><Button variant="outline" onClick={() => setVisible(true)}>First publication</Button>
    <Sheet open={props.open && visible} onOpenChange={setVisible}><SheetContent>
    <SheetHeader><SheetTitle>First publication</SheetTitle><SheetDescription>Status of the version saved at creation.</SheetDescription></SheetHeader>
    <span role="status" className="flex flex-wrap items-center gap-2 text-sm">
    {status.kind === "watch" ? "Checking first publication…" : status.message}
    {status.kind === "uncertain" && <Button onClick={retry}>Check progress</Button>}
    {status.kind === "review" && (version === savedVersion
      ? <Button disabled={disabled} onClick={() => void review({ version, operationId:props.operationId, findings: status.findings, settled })}>Review warnings</Button>
      : "The draft changed. These warnings cannot publish the newer edits.")}
    <Button variant="ghost" onClick={dismissReceipt}>Dismiss</Button>
  </span></SheetContent></Sheet></>;
}
