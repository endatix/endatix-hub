"use client";

import { ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import type { DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { DesignerOwner } from "../../edit-draft/designer-access.server";
import type { DraftChanges } from "../draft-changes";
import { useDraftChanges } from "../use-draft-changes";
import { ChangeList } from "./change-list";
import { ChangesNotLoaded, OtherDraftNote } from "./changes-notes";
import { JsonChangeLines } from "./json-change-lines";

type WhatChangedProps = {
  owner: DesignerOwner;
  /** The saved draft the author is asked about. */
  draft: DraftObservation;
  hasUnsavedChanges: boolean;
  disclosure: Disclosure;
};

type Disclosure = ReturnType<typeof useDisclosure>;

/** What the author has open: it outlives a list that is read again after a save. */
export function useDisclosure(isOpenAtFirst = false) {
  const [isOpen, setIsOpen] = useState(isOpenAtFirst);
  const [isJson, setIsJson] = useState(false);
  return { isOpen, setIsOpen, isJson, setIsJson };
}

const count = (total: number) =>
  `${total.toLocaleString("en-US")} ${total === 1 ? "change" : "changes"}`;

function summaryOf({ isListed, total }: DraftChanges) {
  if (!isListed) return "Not listed";
  return total === 0 ? "No changes" : count(total);
}

function ListNotes({
  changes: { isListed, total, shown },
}: Readonly<{ changes: DraftChanges }>) {
  if (!isListed)
    return (
      <p>
        These changes can&apos;t be listed one by one. Show the JSON to compare
        the two versions.
      </p>
    );
  if (total === 0) return <p>The saved draft is the same as the live form.</p>;
  return shown < total ? (
    <p>
      These are the first {shown} of {count(total)}.
    </p>
  ) : null;
}

function ChangesBody({
  owner,
  draft,
  hasUnsavedChanges,
  disclosure: { isJson, setIsJson },
  changes,
}: Readonly<WhatChangedProps & { changes: DraftChanges }>) {
  return (
    <>
      <section
        aria-label="Changes"
        // A keyboard scrolls it: the rows hold nothing to focus.
        tabIndex={0}
        className="flex max-h-[45dvh] flex-col gap-4 overflow-y-auto border-t p-3 outline-none focus-visible:ring-[3px] focus-visible:ring-focus-ring"
      >
        {hasUnsavedChanges && (
          <p>
            Your unsaved changes are not in this list. They are saved and
            published too.
          </p>
        )}
        {isJson ? (
          <JsonChangeLines owner={owner} draft={draft} />
        ) : (
          <>
            <ListNotes changes={changes} />
            <ChangeList pages={changes.pages} />
          </>
        )}
      </section>
      {changes.total > 0 && (
        <div className="border-t p-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsJson((isShown) => !isShown)}
          >
            {isJson ? "Show the list" : "Show JSON"}
          </Button>
        </div>
      )}
    </>
  );
}

function NoList({
  isOther,
  children,
}: Readonly<{ isOther: boolean; children: ReactNode }>) {
  return (
    <div className="text-sm text-muted-foreground">
      {isOther ? <OtherDraftNote /> : <p>{children}</p>}
    </div>
  );
}

/** What publishing changes for respondents, closed until asked for. Publishing never waits for it. */
export function WhatChanged(props: Readonly<WhatChangedProps>) {
  const { state, readAgain } = useDraftChanges(
    props.owner,
    "list",
    props.draft,
  );
  if (state.step === "loading")
    return (
      <div aria-busy>
        <Skeleton className="h-11 w-full" />
        <output className="sr-only">Loading what changed</output>
      </div>
    );
  if (state.step === "failed")
    return (
      <div className="text-sm">
        <ChangesNotLoaded message={state.message} onReadAgain={readAgain} />
      </div>
    );
  const { changes, isOther } = state;
  if (changes.publishedNumber === null)
    return (
      <NoList isOther={isOther}>
        This is the form&apos;s first version, so there is nothing to compare it
        with.
      </NoList>
    );
  if (changes.isListed && changes.total === 0 && !props.hasUnsavedChanges)
    return (
      <NoList isOther={isOther}>
        No changes: respondents already have this content.
      </NoList>
    );
  return (
    <Collapsible
      className="min-w-0 rounded-md border text-sm"
      data-changes
      open={props.disclosure.isOpen}
      onOpenChange={props.disclosure.setIsOpen}
    >
      <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-md p-3 text-left font-medium outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-focus-ring">
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 group-data-[state=open]:rotate-90"
        />
        What changed since v{changes.publishedNumber}
        <span className="ml-auto font-normal text-muted-foreground">
          {summaryOf(changes)}
        </span>
      </CollapsibleTrigger>
      {isOther && (
        <div className="border-t p-3">
          <OtherDraftNote />
        </div>
      )}
      <CollapsibleContent>
        <ChangesBody {...props} changes={changes} />
      </CollapsibleContent>
    </Collapsible>
  );
}
