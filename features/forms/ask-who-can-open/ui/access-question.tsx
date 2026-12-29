"use client";

import { useId, useState, type ReactNode } from "react";
import { PendingButton } from "@/components/common/pending-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { AccessChoice } from "../who-can-open";
import type { AccessDraft, WhoCanOpenQuestion } from "../use-who-can-open";
import { EnableLimitDialog } from "./enable-limit-dialog";

function Option({
  value,
  children,
}: Readonly<{ value: string; children: ReactNode }>) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <RadioGroupItem id={id} value={value} className="mt-0.5" />
      <Label htmlFor={id} className="leading-5 font-normal">
        {children}
      </Label>
    </div>
  );
}

function LimitOption({
  draft,
  isSaving,
  pick,
}: Readonly<Pick<WhoCanOpenQuestion, "draft" | "isSaving" | "pick">>) {
  const id = useId();
  return (
    <div className="ml-6 flex items-start gap-2">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={draft.limitOnePerUser}
        disabled={isSaving}
        aria-describedby={`${id}-note`}
        onCheckedChange={(checked) =>
          pick({ ...draft, limitOnePerUser: checked === true })
        }
      />
      <div className="grid gap-1">
        <Label htmlFor={id} className="leading-5 font-normal">
          One response per person
        </Label>
        <p id={`${id}-note`} className="text-sm text-muted-foreground">
          You can&apos;t turn this off later.
        </p>
      </div>
    </div>
  );
}

const valueOf = ({ isPublic }: AccessDraft) => {
  if (isPublic === undefined) return "";
  return isPublic ? "anyone" : "organization";
};

/** Who can open the form: picking an answer saves nothing. */
export function AccessQuestion({
  question,
  labelledBy,
}: Readonly<{ question: WhoCanOpenQuestion; labelledBy: string }>) {
  const { draft, isSaving, pick } = question;
  return (
    <div className="grid gap-3">
      <RadioGroup
        aria-labelledby={labelledBy}
        value={valueOf(draft)}
        disabled={isSaving}
        onValueChange={(value) =>
          pick({ isPublic: value === "anyone", limitOnePerUser: false })
        }
      >
        <Option value="anyone">Anyone with the link</Option>
        <Option value="organization">
          Only people in your organization, after they sign in
        </Option>
      </RadioGroup>
      {draft.isPublic === false && (
        <LimitOption draft={draft} isSaving={isSaving} pick={pick} />
      )}
    </div>
  );
}

function choiceOf({
  isPublic,
  limitOnePerUser,
}: AccessDraft): AccessChoice | undefined {
  if (isPublic === undefined) return undefined;
  if (isPublic) return { isPublic };
  return limitOnePerUser ? { isPublic, limitOnePerUser } : { isPublic };
}

/** The buttons under the question. Only Continue saves, and the limit is asked about first. */
export function AccessAnswerButtons({
  question: { draft, problem, isSaving, save, skip },
}: Readonly<{ question: WhoCanOpenQuestion }>) {
  const [isConfirming, setIsConfirming] = useState(false);
  const choice = choiceOf(draft);
  const answer = () => {
    // Said yes to already: the same choice is sent again.
    if (problem?.kind === "unreachable") return void save(problem.choice);
    if (!choice) return;
    if (!choice.isPublic && choice.limitOnePerUser) setIsConfirming(true);
    else void save(choice);
  };
  return (
    <>
      <Button variant="outline" disabled={isSaving} onClick={skip}>
        Not now
      </Button>
      <PendingButton
        pending={isSaving}
        disabled={!choice && problem?.kind !== "unreachable"}
        label={problem?.kind === "unreachable" ? "Try again" : "Continue"}
        pendingLabel="Saving…"
        onClick={answer}
      />
      <EnableLimitDialog
        open={isConfirming}
        onOpenChange={setIsConfirming}
        onConfirm={() => {
          if (choice) void save(choice);
        }}
      />
    </>
  );
}
