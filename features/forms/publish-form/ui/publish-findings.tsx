"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import type { PublicationFinding } from "@/lib/endatix-api/forms/publication-types";
import type { QuestionLinks } from "@/lib/survey-features/survey-design/question-link";
import { cn } from "@/lib/utils";
import type { FindingGroup } from "../finding-groups";
import { findingLocation } from "../finding-location";
import { useAcceptance, type Acceptance } from "./use-acceptance";

/** More places than an author goes through at once. */
const FIRST_PLACES = 5;

type Going = {
  questionLink: QuestionLinks;
  /** Leaves the dialog for the canvas. */
  onGoTo: (go: () => void) => void;
};

function Place({
  path,
  questionLink,
  onGoTo,
}: Readonly<{ path: PublicationFinding["path"] } & Going>) {
  const where = findingLocation(path);
  if (!where) return null;
  const go = path.element ? questionLink(path.element) : undefined;
  return (
    <li className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <span className="min-w-0 wrap-anywhere">{where}</span>
      {go && (
        <Button
          variant="link"
          size="sm"
          className="h-6 shrink-0 px-0 text-xs"
          onClick={() => onGoTo(go)}
        >
          Go to question<span className="sr-only">: {where}</span>
        </Button>
      )}
    </li>
  );
}

function Places({
  findings,
  ...going
}: Readonly<Pick<FindingGroup, "findings"> & Going>) {
  const [isAll, setIsAll] = useState(false);
  const shown = isAll ? findings : findings.slice(0, FIRST_PLACES);
  return (
    <>
      <ul className="flex flex-col gap-1 empty:hidden">
        {shown.map(({ key, path }) => (
          <Place key={key} path={path} {...going} />
        ))}
      </ul>
      {shown.length < findings.length && (
        <Button
          variant="link"
          size="sm"
          className="h-6 self-start px-0 text-xs"
          onClick={() => setIsAll(true)}
        >
          Show all {findings.length} places
        </Button>
      )}
    </>
  );
}

type FindingListProps = {
  title: string;
  isBlocking?: boolean;
  groups: FindingGroup[];
  /** Without it the author can't accept them. */
  acceptance?: Pick<Acceptance, "accepted" | "accept">;
} & Going;

function FindingList({
  title,
  isBlocking = false,
  groups,
  acceptance,
  ...going
}: Readonly<FindingListProps>) {
  if (groups.length === 0) return null;
  return (
    <section>
      <h3 className={cn("mb-2 font-medium", isBlocking && "text-destructive")}>
        {title}
      </h3>
      <ul className="flex flex-col gap-2">
        {groups.map(({ id, message, findings }) => (
          <li key={id} className="flex flex-col gap-2 rounded-md border p-3">
            {acceptance ? (
              <label className="flex cursor-pointer items-start gap-3">
                <Checkbox
                  className="mt-0.5"
                  checked={acceptance.accepted.has(id)}
                  onCheckedChange={(checked) =>
                    acceptance.accept(id, checked === true)
                  }
                />
                <span className="min-w-0 wrap-anywhere">{message}</span>
              </label>
            ) : (
              <p className="wrap-anywhere">{message}</p>
            )}
            <Places findings={findings} {...going} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The findings by what they ask of the author: blocking ones need an edit, every kind of warning its own yes. */
export function FindingLists({
  acceptance,
  canAccept,
  questionLinks,
  onGoTo,
}: Readonly<
  {
    acceptance: Acceptance;
    canAccept: boolean;
    questionLinks: () => QuestionLinks;
  } & Pick<Going, "onGoTo">
>) {
  const [questionLink] = useState(questionLinks);
  const going = { questionLink, onGoTo };
  return (
    <div className="flex flex-col gap-4 text-sm">
      <FindingList
        title="Fix before publishing"
        isBlocking
        groups={acceptance.blocking}
        {...going}
      />
      <FindingList
        title="Warnings"
        groups={acceptance.warnings}
        acceptance={canAccept ? acceptance : undefined}
        {...going}
      />
    </div>
  );
}

type PublishFindingsProps = {
  findings: PublicationFinding[];
  /** The author has changes this check did not see: its warnings can't be accepted. */
  isOutdated: boolean;
  onCancel: () => void;
  onCheckAgain: () => void;
  onPublishAnyway: (accepted: PublicationFinding[]) => void;
  questionLinks: () => QuestionLinks;
} & Pick<Going, "onGoTo">;

/** The findings that stopped a publish. */
export function PublishFindings({
  findings,
  isOutdated,
  onCancel,
  onCheckAgain,
  onPublishAnyway,
  ...going
}: Readonly<PublishFindingsProps>) {
  const acceptance = useAcceptance(findings);
  const canAccept = acceptance.blocking.length === 0 && !isOutdated;
  return (
    <>
      <div className="min-h-0 overflow-y-auto">
        <FindingLists
          acceptance={acceptance}
          canAccept={canAccept}
          {...going}
        />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Back to editing
        </Button>
        {isOutdated && <Button onClick={onCheckAgain}>Check again</Button>}
        {canAccept && (
          <Button
            disabled={!acceptance.isAllAccepted}
            onClick={() => onPublishAnyway(findings)}
          >
            Publish anyway
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
