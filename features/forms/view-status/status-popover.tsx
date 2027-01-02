"use client";

import { CloudIcon, CloudOffIcon } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
} from "react";
import { Spinner } from "@/components/loaders/spinner";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { DesignerOwner } from "../edit-draft/designer-access.server";
import { useIsPhone } from "@/lib/utils/hooks/use-media-query.hook";
import { useLazyModule } from "../ui/use-lazy-module";

export type StatusFacts = {
  owner: DesignerOwner;
  head: FormDraft;
  isUnsaved: boolean;
  isNeverPublished: boolean;
  canPublish: boolean;
};

/** A pointer on its way to Publish crosses the status: opening them starts a check. */
const ENTER_AFTER_MS = 300;
/** Long enough to reach the details from the status without them closing. */
const LEAVE_AFTER_MS = 150;

/** The details and View changes share one chunk: two cost the route more than it has room for. */
export const loadDetails = () => import("./details-on-demand");

/** When the draft was last saved. A save's reply does not say when, so this is when it arrived. */
export function useSavedAt({ version, lastModifiedAt }: FormDraft) {
  const [saved, setSaved] = useState({ version, at: lastModifiedAt });
  if (saved.version !== version)
    setSaved({ version, at: lastModifiedAt ?? new Date().toISOString() });
  return saved.at;
}

export function savedText(at: string | null | undefined) {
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
  const isPinned = useRef(false);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => () => clearTimeout(leaving.current), []);

  const change = (open: boolean) => {
    clearTimeout(leaving.current);
    if (!open) isPinned.current = false;
    setIsOpen(open);
  };
  const pin = () => {
    isPinned.current = true;
    change(true);
  };
  const hover = {
    onPointerEnter: ({ pointerType }: PointerEvent) => {
      if (pointerType !== "mouse") return;
      clearTimeout(leaving.current);
      if (!isOpen)
        leaving.current = setTimeout(() => change(true), ENTER_AFTER_MS);
    },
    onPointerLeave: ({ pointerType }: PointerEvent) => {
      if (pointerType !== "mouse") return;
      clearTimeout(leaving.current);
      if (isPinned.current) return;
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
  return { isOpen, change, pin, hover, content, anchor };
}

export type SaveTone = {
  /** Nothing waits to be saved and nothing is wrong. */
  isSaved?: boolean;
  /** The edits are not being saved; the icon says so where it stands alone. */
  isProblem?: boolean;
};

type StatusTextProps = Pick<StatusFacts, "head" | "isNeverPublished"> &
  SaveTone & { text?: string };

/** The state in words, for the line under the name on a phone, which has no icon or badge. */
function phoneText(
  { text, isSaved, isProblem, ...facts }: Readonly<StatusTextProps>,
  published: string,
) {
  if (text === undefined) return `View only · ${published}`;
  if (isProblem || !isSaved) return text;
  if (facts.isNeverPublished) return published;
  return facts.head.hasUnpublishedChanges ? "Draft changes" : "Up to date";
}

/** What the header reads. A viewer has no save to hear of, only what is published. */
function StatusText(props: Readonly<StatusTextProps>) {
  const { text, isSaved, head, isNeverPublished } = props;
  const unpublished = head.hasUnpublishedChanges && !isNeverPublished;
  const changes = unpublished ? "Unpublished changes" : "Live version";
  const published = isNeverPublished ? "Not published yet" : changes;
  const isMobile = useIsPhone();
  return (
    <>
      <span>
        {isMobile ? phoneText(props, published) : (text ?? published)}
      </span>
      {/* Seen as the mark on Publish; said here. */}
      {!isMobile && text !== undefined && isSaved && unpublished && (
        <span className="sr-only">
          {" · "}
          <span>Unpublished changes</span>
        </span>
      )}
    </>
  );
}

/** A viewer has no `text`, and nothing of theirs waits to be saved. */
function StatusIcon({
  text,
  isSaved,
  isProblem,
}: Readonly<SaveTone & { text?: string }>) {
  const isPending = text !== undefined && !isSaved && !isProblem;
  const cloud = isProblem ? "cloud-off" : "cloud";
  const icon = isPending ? "spinner" : cloud;
  const Icon = isProblem ? CloudOffIcon : CloudIcon;
  return (
    <span
      data-status-icon={icon}
      aria-hidden="true"
      className="shrink-0 max-md:hidden"
    >
      {isPending ? <Spinner size={16} /> : <Icon className="size-4" />}
    </span>
  );
}

/**
 * The one save status, with its details. Without `text` the author may not edit: there is no save to
 * report, only what is published.
 */
export function StatusPopover({
  text,
  isSaved,
  isProblem,
  ...facts
}: Readonly<StatusFacts & SaveTone & { text?: string }>) {
  const id = useId();
  const { isOpen, change, pin, hover, content, anchor } = useDetails();
  // Fetched with the header, so the details still open when the connection is lost.
  const Rows = useLazyModule(loadDetails, isOpen)?.StatusRows;
  const savedAt = useSavedAt(facts.head);
  const draftLine = isSaved ? savedText(savedAt) : text;
  return (
    <Popover open={isOpen} onOpenChange={change}>
      <PopoverAnchor asChild>
        <div
          ref={anchor}
          className={`relative flex min-w-0 items-center gap-1.5 max-lg:size-9 max-lg:justify-center max-md:h-auto max-md:w-full max-md:justify-start max-md:px-1 max-md:text-xs ${isProblem ? "text-warning" : ""}`}
          {...hover}
        >
          <StatusIcon text={text} isSaved={isSaved} isProblem={isProblem} />
          <output
            id={id}
            className="min-w-0 max-lg:sr-only max-md:not-sr-only max-md:line-clamp-2 max-md:leading-tight"
          >
            <StatusText
              text={text}
              isSaved={isSaved}
              isProblem={isProblem}
              {...facts}
            />
          </output>
          {/* Over the text rather than around it, so the status is still announced. */}
          <button
            type="button"
            aria-label="Status details"
            aria-describedby={id}
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            className="absolute inset-0 rounded-sm focus-visible:outline-2 focus-visible:outline-ring max-md:hidden"
            onClick={pin}
            onFocus={pin}
          />
        </div>
      </PopoverAnchor>
      {Rows ? (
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
