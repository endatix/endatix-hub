"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import type { PublicationFinding } from "@/lib/endatix-api/forms/publication-types";

function whereOf({ path }: PublicationFinding) {
  if (path.element) return `Question ${path.element}`;
  return path.page ? `Page ${path.page}` : undefined;
}

function Finding({ finding }: Readonly<{ finding: PublicationFinding }>) {
  const where = whereOf(finding);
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

type PublishFindingsProps = {
  findings: PublicationFinding[];
  onCancel: () => void;
  onPublishAnyway: (accepted: PublicationFinding[]) => void;
};

/** The findings that stopped a publish. Blocking ones need an edit; every warning needs its own yes. */
export function PublishFindings({
  findings,
  onCancel,
  onPublishAnyway,
}: Readonly<PublishFindingsProps>) {
  const [accepted, setAccepted] = useState<ReadonlySet<string>>(new Set());
  const blocking = findings.filter((finding) => finding.blocking);
  const warnings = findings.filter((finding) => !finding.blocking);
  const isBlocked = blocking.length > 0;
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
        {isBlocked && (
          <section>
            <h3 className="mb-2 font-medium text-destructive">
              Fix before publishing
            </h3>
            <ul className="flex flex-col gap-2">
              {blocking.map((finding) => (
                <li key={finding.key} className="rounded-md border p-3">
                  <Finding finding={finding} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {warnings.length > 0 && (
          <section>
            <h3 className="mb-2 font-medium">Warnings</h3>
            <ul className="flex flex-col gap-2">
              {warnings.map((finding) => (
                <li key={finding.key} className="rounded-md border p-3">
                  {isBlocked ? (
                    <Finding finding={finding} />
                  ) : (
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
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Back to editing
        </Button>
        {!isBlocked && (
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
