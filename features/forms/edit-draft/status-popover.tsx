import { useEffect, useId, useRef, useState, type FocusEvent } from "react";
import { CloudCheck, CloudOff, LoaderCircle, TriangleAlert } from "lucide-react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { changesLabel } from "../ui/editor/publication-status";
import { useHeaderStatus, type HeaderDraft } from "../ui/editor/header-status-context";

const labels = {
  saving: "Saving…", saved: "Saved", auth: "Sign in to save", conflict: "Changed elsewhere",
  recovery: "Recovery needed", error: "Save failed", modeChanged: "Reopen the designer", offline: "Offline", invalid: "Unsaved JSON",
};
type Props = {draft: HeaderDraft; dirty: boolean};

function saveCopy({draft: {view}, dirty}: Props) {
  const label = dirty && view.status === "saved" ? "Unsaved changes" : labels[view.status];
  const local = `${view.count} ${view.count === 1 ? "change" : "changes"} on this device`;
  if (view.status === "offline") return {text: `Offline · ${local}`, label, detail: `${local}, they sync when you reconnect`, Icon: CloudOff};
  if (view.status === "saving") return {text: label, label, detail: "Sending your changes", Icon: LoaderCircle};
  if (view.status === "conflict") return {text: label, label, detail: "Your changes are kept on this device. Editing is paused until you resolve the conflict.", Icon: TriangleAlert};
  if (view.status !== "saved") return {text: label, label, detail: view.message, Icon: TriangleAlert};
  const at = view.head.lastModifiedAt;
  const detail = at ? `Draft saved at ${new Date(at).toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"})}` : undefined;
  return {text: view.head.activeNumber == null ? `${label} · Not published yet` : label, label, detail, Icon: CloudCheck};
}

function StatusRow({label, value, detail}: Readonly<{label: string; value: string; detail?: string}>) {
  return <div className="grid grid-cols-[4rem_1fr] gap-2"><dt className="text-muted-foreground">{label}</dt>
    <dd>{value}{detail && <small className="block text-muted-foreground">{detail}</small>}</dd></div>;
}

function publishedDetail(at?: string | null, user?: string | null) {
  if (!at) return undefined;
  const by = user ? ` by user ${user}` : "";
  return `Published ${new Date(at).toLocaleString()}${by}`;
}

function StatusRows({draft, saved}: Readonly<{draft: HeaderDraft; saved: ReturnType<typeof saveCopy>}>) {
  const {observation} = useHeaderStatus();
  const {head, count} = draft.view;
  const {facts} = observation ?? {};
  const live = facts?.activeNumber === undefined ? head.activeNumber : facts.activeNumber;
  const detail = publishedDetail(facts?.publishedAt, facts?.publishedBy);
  return <dl className="flex flex-col gap-3 text-sm">
    <StatusRow label="Draft" value={saved.label} detail={saved.detail}/>
    <StatusRow label="Live" value={live == null ? "Not published yet" : `v${live}`} detail={detail}/>
    {live != null && <StatusRow label="Changes" value={changesLabel(head, facts?.diff?.changes.length)} detail={count ? "Comparison of the saved draft" : undefined}/>}
    {(head.hasUnpublishedChanges || count > 0) && <ChecksRow count={count}/>}
  </dl>;
}

function ChecksRow({count}: Readonly<{count: number}>) {
  const {observation} = useHeaderStatus();
  const check = observation?.facts?.check ?? (observation ? "Unavailable" : "Pending");
  return <StatusRow label="Checks" value={`Export names · ${check}`} detail={count ? "Last check of the saved draft" : undefined}/>;
}

function useStatusDisclosure() {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const cancel = () => clearTimeout(timer.current);
  const show = () => { cancel(); setOpen(true); };
  const ownsFocus = (target: EventTarget | null) => target === trigger.current || target === content.current;
  const leave = () => {
    cancel();
    if (!ownsFocus(document.activeElement)) timer.current = setTimeout(() => setOpen(false), 150);
  };
  const blur = (event: FocusEvent) => {if (!ownsFocus(event.relatedTarget)) setOpen(false);};
  useEffect(() => cancel, []);
  return {open, setOpen, show, leave, blur, trigger, content};
}

export function StatusPopover(props: Readonly<Props>) {
  const {open, setOpen, show, leave, blur, trigger, content} = useStatusDisclosure();
  const id = useId();
  const saved = saveCopy(props);
  const {refresh} = useHeaderStatus();
  useEffect(() => {if (open) refresh();}, [open, refresh]);
  const warning = ["offline", "conflict"].includes(props.draft.view.status);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverAnchor asChild><button ref={trigger} type="button" aria-controls={id} aria-describedby={open ? id : undefined} aria-expanded={open} aria-live="polite" data-warning={warning}
      className="flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] text-muted-foreground hover:bg-accent aria-expanded:bg-accent data-[warning=true]:text-warning focus-visible:outline-2 focus-visible:outline-ring"
      onPointerEnter={show} onPointerLeave={leave} onFocus={show} onBlur={blur} onClick={show}>
      <saved.Icon aria-hidden className="size-4 shrink-0"/><span className="max-sm:sr-only">{saved.text}</span>
    </button></PopoverAnchor>
    <PopoverContent ref={content} tabIndex={-1} role="group" id={id} aria-label="Form status" align="start" onBlur={blur} onPointerEnter={show} onPointerLeave={leave}
      onEscapeKeyDown={() => trigger.current?.focus()} onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}>
      <StatusRows draft={props.draft} saved={saved}/>
    </PopoverContent>
  </Popover>;
}
