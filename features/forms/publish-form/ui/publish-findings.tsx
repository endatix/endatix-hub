"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import type { PublicationFinding } from "@/lib/endatix-api/forms/publication-types";
import { cn } from "@/lib/utils";
import { findingLocation } from "../finding-location";

function Finding({ finding }: Readonly<{ finding: PublicationFinding }>) {
  const where = findingLocation(finding.path);
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="wrap-anywhere">{finding.message}</span>
      {where && (
        <span className="text-xs wrap-anywhere text-muted-foreground">
          {where}
        </span>
      )}
    </span>
  );
}

function FindingList({
  title,
  isBlocking = false,
  findings,
  children,
}: Readonly<{
  title: string;
  isBlocking?: boolean;
  findings: PublicationFinding[];
  children: (finding: PublicationFinding) => ReactNode;
}>) {
  if (findings.length === 0) return null;
  return (
    <section>
      <h3 className={cn("mb-2 font-medium", isBlocking && "text-destructive")}>
        {title}
      </h3>
      <ul className="flex flex-col gap-2">
        {findings.map((finding) => (
          <li key={finding.key} className="rounded-md border p-3">
            {children(finding)}
          </li>
        ))}
      </ul>
    </section>
  );
}

type PublishFindingsProps = {
  findings: PublicationFinding[];
  /** The author has changes this check did not see: its warnings can't be accepted. */
  isOutdated: boolean;
  checkAgainLabel: string;
  onCancel: () => void;
  onCheckAgain: () => void;
  onPublishAnyway: (accepted: PublicationFinding[]) => void;
};

/** The findings that stopped a publish. Blocking ones need an edit; every warning needs its own yes. */
export function PublishFindings({
  findings,
  isOutdated,
  checkAgainLabel,
  onCancel,
  onCheckAgain,
  onPublishAnyway,
}: Readonly<PublishFindingsProps>) {
  const [accepted, setAccepted] = useState<ReadonlySet<string>>(new Set());
  const blocking = findings.filter((finding) => finding.blocking);
  const warnings = findings.filter((finding) => !finding.blocking);
  const canAccept = blocking.length === 0 && !isOutdated;
  const accept = (key: string, isAccepted: boolean) =>
    setAccepted((keys) => {
      const next = new Set(keys);
      if (isAccepted) next.add(key);
      else next.delete(key);
      return next;
    });

  return (
    <>
      <div className="flex max-h-[50vh] flex-col gap-4 overflow-y-auto text-sm">
        <FindingList
          title="Fix before publishing"
          isBlocking
          findings={blocking}
        >
          {(finding) => <Finding finding={finding} />}
        </FindingList>
        <FindingList title="Warnings" findings={warnings}>
          {(finding) =>
            canAccept ? (
              <label className="flex cursor-pointer items-start gap-3">
                <Checkbox
                  className="mt-0.5"
                  checked={accepted.has(finding.key)}
                  onCheckedChange={(checked) =>
                    accept(finding.key, checked === true)
                  }
                />
                <Finding finding={finding} />
              </label>
            ) : (
              <Finding finding={finding} />
            )
          }
        </FindingList>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Back to editing
        </Button>
        {isOutdated && (
          <Button onClick={onCheckAgain}>{checkAgainLabel}</Button>
        )}
        {canAccept && (
          <Button
            disabled={warnings.some(({ key }) => !accepted.has(key))}
            onClick={() => onPublishAnyway(warnings)}
          >
            Publish anyway
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
