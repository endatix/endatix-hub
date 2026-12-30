"use client";

import { InfoIcon } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
} from "react";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import type * as StatusRows from "./status-rows";

export type StatusFacts = {
  owner: DesignerOwner;
  head: FormDraft;
  isUnsaved: boolean;
  isNeverPublished: boolean;
  canPublish: boolean;
};

type Rows = typeof StatusRows.default;

/** Long enough to reach the details from the status without them closing. */
const LEAVE_AFTER_MS = 150;

const loadRows = () => import("./status-rows");

/** Loaded once the header shows, so the details still open when the connection is lost. */
function useRows() {
  const [rows, setRows] = useState<{ Rows: Rows }>();
  useEffect(() => {
    if (rows) return;
    let isGone = false;
    void loadRows().then(
      (loaded) => {
        if (!isGone) setRows({ Rows: loaded.default });
      },
      () => undefined,
    );
    return () => {
      isGone = true;
    };
  }, [rows]);
  return rows?.Rows;
}

/** When the draft was last saved. A save's reply does not say when, so this is when it arrived. */
function useSavedAt({ version, lastModifiedAt }: FormDraft) {
  const [saved, setSaved] = useState({ version, at: lastModifiedAt });
  if (saved.version !== version)
    setSaved({ version, at: lastModifiedAt ?? new Date().toISOString() });
  return saved.at;
}

function savedText(at: string | null | undefined) {
  if (!at) return "Saved";
  const when = new Date(at);
  const time = when.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
  const isToday = when.toDateString() === new Date().toDateString();
  return isToday
    ? `Saved at ${time}`
    : `Saved on ${when.toLocaleDateString(undefined, { day: "numeric", month: "long" })} at ${time}`;
}

/** Opens on hover, focus or click. It never takes focus: the details are for reading. */
function useDetails() {
  const [isOpen, setIsOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const isPinned = useRef(false);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => () => clearTimeout(leaving.current), []);

  const change = (open: boolean) => {
    clearTimeout(leaving.current);
    if (open) setHasOpened(true);
    else isPinned.current = false;
    setIsOpen(open);
  };
  const pin = () => {
    isPinned.current = true;
    change(true);
  };
  const hover = {
    onPointerEnter: ({ pointerType }: PointerEvent) => {
      if (pointerType === "mouse") change(true);
    },
    onPointerLeave: ({ pointerType }: PointerEvent) => {
      if (pointerType !== "mouse" || isPinned.current) return;
      leaving.current = setTimeout(() => change(false), LEAVE_AFTER_MS);
    },
  };
  const content: ComponentProps<typeof PopoverContent> = {
    ...hover,
    align: "start",
    onOpenAutoFocus: (event) => event.preventDefault(),
    onCloseAutoFocus: (event) => event.preventDefault(),
    // The status itself opens them, so a press on it is not a press outside.
    onInteractOutside: (event) => {
      if (anchor.current?.contains(event.target as Node))
        event.preventDefault();
    },
  };
  return { isOpen, hasOpened, change, pin, hover, content, anchor };
}

/** What the header reads. A viewer has no save to hear of, only what is published. */
function StatusText({
  text,
  head,
  isNeverPublished,
}: Readonly<
  Pick<StatusFacts, "head" | "isNeverPublished"> & { text?: string }
>) {
  const unpublished = head.hasUnpublishedChanges && !isNeverPublished;
  const published = unpublished ? "Unpublished changes" : "Live version";
  if (text === undefined)
    return <span>{isNeverPublished ? "Not published yet" : published}</span>;
  return (
    <>
      <span>{text}</span>
      {text === "Saved" && unpublished && (
        <>
          {" · "}
          <span>Unpublished changes</span>
        </>
      )}
    </>
  );
}

/**
 * The one save status, with its details. Without `text` the author may not edit: there is no save to
 * report, only what is published.
 */
export function StatusPopover({
  text,
  ...facts
}: Readonly<StatusFacts & { text?: string }>) {
  const id = useId();
  const { isOpen, hasOpened, change, pin, hover, content, anchor } =
    useDetails();
  const Rows = useRows();
  const savedAt = useSavedAt(facts.head);
  const draftLine = text === "Saved" ? savedText(savedAt) : text;
  return (
    <Popover open={isOpen} onOpenChange={change}>
      <PopoverAnchor asChild>
        <div
          ref={anchor}
          className="relative flex min-w-0 items-center"
          {...hover}
        >
          <output id={id} className="min-w-0 max-md:sr-only">
            <StatusText text={text} {...facts} />
          </output>
          {/* Over the text rather than around it, so the status is still announced. */}
          <button
            type="button"
            aria-label="Status details"
            aria-describedby={id}
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            className="absolute inset-0 rounded-sm focus-visible:outline-2 focus-visible:outline-ring max-md:static max-md:flex max-md:size-9 max-md:items-center max-md:justify-center"
            onClick={pin}
            onFocus={pin}
          >
            <InfoIcon className="size-4 md:hidden" aria-hidden="true" />
          </button>
        </div>
      </PopoverAnchor>
      {Rows && hasOpened ? (
        <Rows
          {...facts}
          isOpen={isOpen}
          draftLine={draftLine}
          content={content}
        />
      ) : (
        <PopoverContent {...content}>
          {draftLine !== undefined && <p>Draft: {draftLine}</p>}
        </PopoverContent>
      )}
    </Popover>
  );
}
