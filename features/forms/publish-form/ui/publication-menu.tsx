import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { menuReasons } from "../../ui/editor/publication-status";
import { useHeaderStatus, type HeaderDraft } from "../../ui/editor/header-status-context";
import { ViewChanges } from "./view-changes";
import { DiscardDialog, type DiscardReview } from "./discard-dialog";
import { useSurveyDesigner } from "@/lib/survey-features/designer/design-survey.context";
import { reviewedDiscard } from "../status-observation";
import { useReviewConflict } from "../../edit-draft/conflict-review";

interface ItemProps { name: string; reason?: string; select?: () => void; destructive?: boolean }
function ActionItem({name, reason, select, destructive}: Readonly<ItemProps>) {
  return <DropdownMenuItem aria-disabled={!select || !!reason} className="aria-disabled:text-muted-foreground" variant={destructive ? "destructive" : "default"}
    onSelect={event => { if (!select || reason) event.preventDefault(); else select(); }}>
    <span>{name}{reason && <small className="block text-muted-foreground">{reason}</small>}</span>
  </DropdownMenuItem>;
}

interface Props { draft: HeaderDraft; publish?: () => void; reason: string; pendingTheme?: boolean; splitVariant?: "default" | "outline" }
function useMenuReasons(draft: HeaderDraft) {
  const {observation} = useHeaderStatus();
  const reasons = menuReasons(draft.view.head, draft.view.status);
  if (!observation?.facts?.diff && !reasons.view && draft.view.status !== "saved") {
    const view = draft.view.status === "offline" ? "Reconnect to view the saved changes" : "Wait for a successful save to view changes";
    return {...reasons, view};
  }
  return reasons;
}

function useLocalDiscardReason(draft: HeaderDraft, pendingTheme?: boolean) {
  const designer = useSurveyDesigner();
  if (pendingTheme) return "Save the theme before discarding.";
  if (!draft.controller.isSaved || designer.hasUnsavedChanges || designer.hasJsonErrors) return "Wait until the draft is saved";
  return "";
}

function useDiscardReview(draft: HeaderDraft, pendingTheme?: boolean) {
  const local = useLocalDiscardReason(draft, pendingTheme);
  const {observation} = useHeaderStatus();
  const [review, setReview] = useState<DiscardReview>();
  useEffect(() => {
    if (draft.view.status === "conflict" || draft.view.status === "recovery") setReview(undefined);
  }, [draft.view.status]);
  const status = menuReasons(draft.view.head, draft.view.status).discard;
  const target = reviewedDiscard(draft.view.head, observation?.facts?.diff);
  const reason = status || local || (!target ? "The live version must be verified before discarding." : "");
  const select = () => { if (target) setReview({...target, head: draft.view.head, revision: draft.controller.revision}); };
  return {review, select, reason, dirty: !!local, close: () => setReview(undefined)};
}

export function PublicationMenu({draft, publish, reason, pendingTheme, splitVariant}: Readonly<Props>) {
  const [view, setView] = useState(false);
  const discard = useDiscardReview(draft, pendingTheme);
  const trigger = useRef<HTMLButtonElement>(null);
  const {view: viewReason} = useMenuReasons(draft);
  const menu = useActionsMenu();
  return <><DropdownMenu open={menu.open} onOpenChange={menu.toggle}>
    <DropdownMenuTrigger asChild><Button ref={trigger} variant={splitVariant ?? "outline"} size="icon" className={splitVariant && "w-[35px] rounded-l-none rounded-r-lg data-[variant=default]:ml-px data-[variant=outline]:-ml-px"}
      id={`draft-actions-${draft.formId}`} aria-label="Draft actions"><ChevronDown className="size-[15px]"/></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" onKeyDown={event => closeOnTab(event, menu.toggle)}
      onCloseAutoFocus={event => {if (view || discard.review || menu.reviewing.current) event.preventDefault();}}>
      <DropdownMenuGroup><ViewItem reason={viewReason} open={() => setView(true)}/>
        {menu.review && <ActionItem name="Review conflict…" select={menu.review}/>}
        <ActionItem name="Discard changes…" destructive reason={discard.reason} select={discard.select}/>
      </DropdownMenuGroup><DropdownMenuSeparator/><DropdownMenuGroup><ActionItem name="Version history" reason="Phase 2"/></DropdownMenuGroup>
    </DropdownMenuContent></DropdownMenu>
    {discard.review && <DiscardDialog draft={draft} {...discard} review={discard.review} trigger={trigger}/>}
    {view && <ViewChanges draft={draft} trigger={trigger} reason={reason} close={() => setView(false)}
      publish={publish && (() => {setView(false); publish();})}/>}</>;
}

function useActionsMenu() {
  const [open, setOpen] = useState(false);
  const {refresh} = useHeaderStatus();
  const reviewConflict = useReviewConflict();
  const reviewing = useRef(false);
  const toggle = (visible: boolean) => {
    setOpen(visible);
    if (visible) { reviewing.current = false; refresh(); }
  };
  const review = reviewConflict && (() => { reviewing.current = true; reviewConflict(); });
  return {open, toggle, review, reviewing};
}

function ViewItem({reason, open}: Readonly<{reason: string; open(): void}>) {
  return <DropdownMenuItem ref={focusItem} className="aria-disabled:text-muted-foreground" aria-disabled={!!reason}
    onSelect={event => {if (reason) event.preventDefault(); else open();}}>
    <span>View changes{reason && <small className="block text-muted-foreground">{reason}</small>}</span></DropdownMenuItem>;
}

function closeOnTab(event: React.KeyboardEvent, setOpen: (open: boolean) => void) {
  if (event.key !== "Tab") return;
  event.preventDefault();
  setOpen(false);
}
function focusItem(item: HTMLDivElement | null) {
  if (item) queueMicrotask(() => { if (item.isConnected) item.focus(); });
}
