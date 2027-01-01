"use client";

import {
  useEffect,
  useEffectEvent,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { PopoverContent } from "@/components/ui/popover";
import { withBasePath } from "@/lib/hosting";
import type { Form } from "@/types";
import { ownerHeaders } from "../edit-draft/owner-headers";
import { isNeverPublished } from "@/lib/forms/is-never-published";
import { publishedDetail } from "../published-detail";
import { useDraftChanges } from "../publish-form/use-draft-changes";
import { useDraftCheck } from "../publish-form/use-draft-check";
import type { SaveAction } from "../edit-draft/draft-save-status";
import type { StatusFacts } from "./status-popover";

type Props = StatusFacts & {
  isOpen: boolean;
  /** What the header says about saving; absent for an author who may not edit. */
  draftLine: string | undefined;
  content: ComponentProps<typeof PopoverContent>;
};

function Row({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <div className="grid grid-cols-[5rem_1fr] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function liveText(form: Form) {
  if (isNeverPublished(form)) return "Not published yet";
  if (!form.isEnabled) return "Closed";
  const version = form.activeNumber ? `v${form.activeNumber} · ` : "";
  return `${version}${publishedDetail(form)}`;
}

// A lost answer reads as a refused one.
const readLive = (owner: Props["owner"]): Promise<string> =>
  fetch(withBasePath(`/api/hub/v0/forms/${owner.formId}/live-form`), {
    headers: ownerHeaders(owner),
  })
    .then(async (response) => {
      if (!response.ok) throw response;
      return liveText(await response.json());
    })
    .catch(() => "Could not read");

/** Read again each time the details open: a colleague may have published since. */
function LiveLine({
  owner,
  activeNumber,
}: Readonly<{
  owner: Props["owner"];
  activeNumber: number | null | undefined;
}>) {
  const [text, setText] = useState("Loading…");
  useEffect(() => {
    let isLate = false;
    void readLive(owner).then((next) => {
      if (!isLate) setText(next);
    });
    return () => {
      isLate = true;
    };
  }, [owner, activeNumber]);
  return text;
}

function ReadChanges({ owner, head }: Readonly<Pick<Props, "owner" | "head">>) {
  const { state } = useDraftChanges(owner, "list", head);
  if (state.step === "loading") return "Counting…";
  if (state.step === "failed") return "Could not read";
  if (state.isOther) return "Changed elsewhere";
  if (!state.changes.isListed) return "Not listed";
  return state.changes.total ? `${state.changes.total} not published` : "None";
}

function ChangesLine({
  owner,
  head,
  isUnsaved,
}: Readonly<Pick<Props, "owner" | "head" | "isUnsaved">>) {
  // An edit that is not saved is in no count yet, and "None" would deny it.
  if (isUnsaved) return "Not counted until saved";
  if (!head.hasUnpublishedChanges) return "None";
  const draft = `${head.version}:${head.baselineToken ?? ""}`;
  return <ReadChanges key={draft} owner={owner} head={head} />;
}

function useRetryAtOpening(
  isOpen: boolean,
  isUnanswered: boolean,
  checkAgain: (() => void) | undefined,
) {
  const retry = useEffectEvent(() => {
    if (isUnanswered) checkAgain?.();
  });
  useEffect(() => {
    if (isOpen) retry();
  }, [isOpen]);
}

/**
 * One check of each saved draft, run while the details are open on it: closing them stops one still
 * running, and one with no answer runs again at the next opening.
 */
function useChecksLine({
  owner,
  head,
  isOpen,
  isUnsaved,
  canPublish,
  draftLine,
}: Props) {
  const draft = `${head.version}:${head.baselineToken ?? ""}`;
  const [asked, setAsked] = useState<string | false>();
  // An unsaved edit forgets it: nothing is checked again until the details are opened.
  const due = !isUnsaved && (isOpen ? draft : asked);
  if (due !== asked) setAsked(due);
  // A viewer has no Checks line, so nothing is checked for them.
  const isOff = draftLine === undefined || !canPublish || asked !== draft;
  const { check, isChecking, checkAgain } = useDraftCheck(owner, head, isOff);
  if (!isOpen && isChecking) setAsked(false);
  // A check that closing stopped starts again by itself.
  useRetryAtOpening(
    isOpen,
    check.step === "unknown" && !isChecking,
    checkAgain,
  );
  return checksText(check, isChecking);
}

function checksText(
  check: ReturnType<typeof useDraftCheck>["check"],
  isChecking: boolean,
) {
  if (isChecking) return "Checking…";
  if (check.step !== "checked") return "Not checked";
  return check.findings.length
    ? `${check.findings.length} to review`
    : "No problems";
}

export default function StatusRows(props: Readonly<Props>) {
  const { owner, head, draftLine, isNeverPublished: isNew, content } = props;
  const checks = useChecksLine(props);
  const isEditor = draftLine !== undefined;
  return (
    <PopoverContent {...content} aria-label="Status details">
      <dl className="flex flex-col gap-2 text-sm">
        {isEditor && <Row label="Draft">{draftLine}</Row>}
        <Row label="Live">
          <LiveLine owner={owner} activeNumber={head.activeNumber} />
        </Row>
        {isEditor && !isNew && (
          <Row label="Changes">
            <ChangesLine
              owner={owner}
              head={head}
              isUnsaved={props.isUnsaved}
            />
          </Row>
        )}
        {isEditor && <Row label="Checks">{checks}</Row>}
      </dl>
    </PopoverContent>
  );
}

function MenuAction({ label, run, href }: Readonly<SaveAction>) {
  return (
    <DropdownMenuItem
      className="min-h-11"
      asChild={href !== undefined}
      onSelect={run}
    >
      {href === undefined ? (
        label
      ) : (
        <a href={withBasePath(href)} target="_blank">
          {label}
        </a>
      )}
    </DropdownMenuItem>
  );
}

/** The draft and live times, which the header has no room for. */
function PhoneState({
  owner,
  head,
  draftLine,
}: Readonly<Pick<Props, "owner" | "head" | "draftLine">>) {
  return (
    <dl className="flex max-w-64 flex-col gap-1 p-2 text-xs">
      {draftLine !== undefined && <Row label="Draft">{draftLine}</Row>}
      <Row label="Live">
        <LiveLine owner={owner} activeNumber={head.activeNumber} />
      </Row>
    </dl>
  );
}

/** What a phone's header has no room for, at the top of its menu. */
export function PhoneMenuItems({
  owner,
  head,
  draftLine,
  actions,
  onCopyLink,
  onSaveTheme,
}: Readonly<
  Pick<Props, "owner" | "head" | "draftLine"> & {
    actions: SaveAction[];
    onCopyLink: () => void;
    /** Present only while the theme has a change that is not saved. */
    onSaveTheme: (() => void) | undefined;
  }
>) {
  return (
    <>
      <PhoneState owner={owner} head={head} draftLine={draftLine} />
      <DropdownMenuSeparator />
      {actions.map((action) => (
        <MenuAction key={action.label} {...action} />
      ))}
      <MenuAction label="Copy link" run={onCopyLink} />
      {onSaveTheme && <MenuAction label="Save theme" run={onSaveTheme} />}
    </>
  );
}
