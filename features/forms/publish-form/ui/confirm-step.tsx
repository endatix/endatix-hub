"use client";

import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import type { PublicationFinding } from "@/lib/endatix-api/forms/publication-types";
import type { QuestionLinks } from "@/lib/survey-features/survey-design/question-link";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type { DesignerOwner } from "../../edit-draft/designer-access.server";
import { useDraftCheck, type DraftCheck } from "../use-draft-check";
import type { PublishForm } from "../use-publish-form";
import { onSingleClick } from "./on-single-click";
import { FindingLists } from "./publish-findings";
import { useAcceptance } from "./use-acceptance";

const NONE: PublicationFinding[] = [];

function summaryOf(check: DraftCheck, isChecking: boolean, isBlocked: boolean) {
  if (isChecking) return "Checking the draft…";
  if (check.step === "unknown") return "The draft is checked when you publish.";
  if (check.findings.length === 0) return "No problems found.";
  return isBlocked
    ? "This draft can't be published yet."
    : "Accept the warnings to publish.";
}

type ConfirmStepProps = {
  owner: DesignerOwner;
  savedDraft: FormDraft;
  hasUnsavedChanges: boolean;
  questionLinks: () => QuestionLinks;
  onGoTo: (go: () => void) => void;
  publishing: Pick<PublishForm, "publish" | "close">;
  children: ReactNode;
};

/** The question, with what the checks say about the draft meanwhile. Publishing never waits for them. */
export function ConfirmStep({
  owner,
  savedDraft,
  hasUnsavedChanges,
  questionLinks,
  onGoTo,
  publishing: { publish, close },
  children,
}: Readonly<ConfirmStepProps>) {
  const { check, isChecking, checkAgain } = useDraftCheck(
    owner,
    savedDraft,
    hasUnsavedChanges,
  );
  const findings = check.step === "checked" ? check.findings : NONE;
  const acceptance = useAcceptance(findings);
  const isBlocked = acceptance.blocking.length > 0;
  const canPublish = isChecking || acceptance.isAllAccepted;
  /** Nothing is accepted while a new check may find something else. */
  const accepted = isChecking ? NONE : findings;
  const summary = useId();
  return (
    <>
      <div className="-mx-6 flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-1">
        <div className="flex min-h-6 items-center justify-between gap-2 text-sm text-muted-foreground">
          <output id={summary}>
            {summaryOf(check, isChecking, isBlocked)}
          </output>
          {checkAgain && (
            <Button
              variant="link"
              size="sm"
              className="h-6 px-0 aria-disabled:opacity-50"
              aria-disabled={isChecking}
              onClick={() => {
                if (!isChecking) checkAgain();
              }}
            >
              Check again
            </Button>
          )}
        </div>
        {findings.length > 0 && (
          <FindingLists
            acceptance={acceptance}
            canAccept={!isBlocked && !isChecking}
            questionLinks={questionLinks}
            onGoTo={onGoTo}
          />
        )}
        {children}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        {/* A button of its own, so an Enter held on the step before does not answer the question. */}
        <Button
          key="confirm"
          // Not `disabled`: a warning that arrives must not take the focus away.
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          aria-disabled={!canPublish}
          aria-describedby={canPublish ? undefined : summary}
          onClick={onSingleClick(() => {
            if (canPublish) publish({ draft: savedDraft, findings: accepted });
          })}
        >
          {!isChecking && acceptance.warnings.length > 0
            ? "Publish anyway"
            : "Publish"}
        </Button>
      </DialogFooter>
    </>
  );
}
