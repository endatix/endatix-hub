"use client";

import type { Route } from "next";
import Link from "next/link";
import { UserCheck } from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formRoutes } from "@/lib/routes/form-routes";
// Not from the index, which brings the Share dialog and its drawer into this chunk.
import { FormAccessLine } from "../../share-form/ui/form-access-line";
import { SharePanel } from "../../share-form/ui/share-panel";
import { LIMIT_IS_ON } from "../tell-who-can-open";
import {
  problemText,
  type AccessProblem,
  type WhoCanOpenQuestion,
} from "../use-who-can-open";
import { AccessQuestion } from "./access-question";
import { AccessNotKnown, CheckingAccess } from "./access-unknown";

type AfterPublishProps = {
  formId: string;
  isFirst: boolean;
  question: WhoCanOpenQuestion;
  /** The id of the title that asks the question. */
  labelledBy: string;
  onNavigate: () => void;
};

const respondedMoreThanOnce = (people: number) =>
  `${people} ${people === 1 ? "person has" : "people have"} already responded more than once, so "one response per person" can't be turned on. No response was deleted.`;

function RepeatedResponses({
  responsesHref,
  isAsking,
  isSaving,
  onContinue,
  onNavigate,
}: Readonly<{
  responsesHref: Route;
  /** Once the question ended, a choice would undo what a colleague set. */
  isAsking: boolean;
  isSaving: boolean;
  onContinue: () => void;
  onNavigate: () => void;
}>) {
  return (
    <AlertAction className="flex-wrap gap-2">
      {isAsking && (
        <Button size="sm" disabled={isSaving} onClick={onContinue}>
          Continue without the limit
        </Button>
      )}
      <Button size="sm" variant="outline" asChild>
        <Link href={responsesHref} onClick={onNavigate}>
          Open responses
        </Link>
      </Button>
    </AlertAction>
  );
}

function Problem({
  problem,
  formId,
  question: { isAsking, isSaving, save },
  onNavigate,
}: Readonly<
  Pick<AfterPublishProps, "formId" | "question" | "onNavigate"> & {
    problem: AccessProblem;
  }
>) {
  const people =
    problem.kind === "refused" ? problem.peopleWithSeveral : undefined;
  return (
    <Alert variant="destructive">
      <AlertTitle>
        {problem.kind === "unreachable"
          ? "We could not confirm your choice"
          : "Your choice was not saved"}
      </AlertTitle>
      <AlertDescription>
        {people ? respondedMoreThanOnce(people) : problemText(problem)}
      </AlertDescription>
      {people && (
        <RepeatedResponses
          responsesHref={formRoutes.submissions(formId)}
          isAsking={isAsking}
          isSaving={isSaving}
          onContinue={() => void save({ isPublic: false })}
          onNavigate={onNavigate}
        />
      )}
    </Alert>
  );
}

function LimitLine() {
  return (
    <div className="flex items-start gap-2 text-sm">
      <UserCheck
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <p>{LIMIT_IS_ON}</p>
    </div>
  );
}

function Access({
  formId,
  isFirst,
  question: { known, refusal, readAnew },
  onNavigate,
}: Readonly<Omit<AfterPublishProps, "labelledBy">>) {
  if (known === undefined) return <CheckingAccess />;
  const share = known ?? { access: null };
  return (
    <>
      {!known && (
        <AccessNotKnown
          refusal={refusal}
          onCheckAgain={() => void readAnew()}
        />
      )}
      {known?.access.limitOnePerUser && <LimitLine />}
      {isFirst || known?.access.isEnabled === false ? (
        <div data-share>
          <SharePanel formId={formId} share={share} onNavigate={onNavigate} />
        </div>
      ) : (
        <FormAccessLine {...share} onNavigate={onNavigate} />
      )}
    </>
  );
}

/** What follows the receipt: the question after a first publish, then who can open the form and how to share it. */
export function AfterPublish(props: Readonly<AfterPublishProps>) {
  const { question, labelledBy } = props;
  const { problem, isAsking } = question;
  return (
    <>
      {problem && <Problem {...props} problem={problem} />}
      {isAsking ? (
        <AccessQuestion question={question} labelledBy={labelledBy} />
      ) : (
        <Access {...props} />
      )}
    </>
  );
}
