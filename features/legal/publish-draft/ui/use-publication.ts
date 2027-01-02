import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import { Result, type ResultType } from "@/lib/result";
import type { DraftWriter } from "../../shared/draft-writer";
import { readLegalVersionAction } from "../../shared/read-legal-version.action";
import type { PublicationAttempt, PublicationOutcome } from "../publication";
import {
  checkPublicationAction,
  publishLegalDraftAction,
} from "../publish-draft.action";

/** The draft as the admin is shown it; publishing names exactly this. */
export interface Review {
  version: string;
  publishedNumber: number;
  markdown: string;
  /** The published text it replaces; empty for a first version. */
  before: string;
  currentEffectiveAt?: string;
}

export type Publication =
  | { step: "preparing" }
  | { step: "blocked"; notice: string }
  | { step: "review"; review: Review; notice?: string; busy?: boolean }
  /** Sent, and nothing is known about what became of it. */
  | {
      step: "unknown";
      review: Review;
      attempt: PublicationAttempt;
      busy?: boolean;
    };

export type Choice = Pick<PublicationAttempt, "change" | "effectiveAt">;

const NOT_SAVED =
  "Your latest text is not saved, so there is nothing safe to publish. Close this and check the draft.";

async function prepare(
  kind: LegalDocumentKind,
  draft: DraftWriter,
): Promise<Publication> {
  const { status, text, document } = await draft.settle();
  if (status !== "saved") return { step: "blocked", notice: NOT_SAVED };
  if (!document.hasUnpublishedChanges) {
    return { step: "blocked", notice: "There are no changes to publish." };
  }

  const { version, publishedNumber, current } = document;
  const review = {
    version,
    publishedNumber,
    markdown: text,
    before: "",
    currentEffectiveAt: current?.effectiveAt,
  };
  if (!publishedNumber) return { step: "review", review };

  const published = await readLegalVersionAction(kind, publishedNumber);
  if (Result.isError(published)) {
    return { step: "blocked", notice: published.message };
  }
  return {
    step: "review",
    review: { ...review, before: published.value.markdown },
  };
}

const answered = (
  result: ResultType<PublicationOutcome>,
): PublicationOutcome =>
  Result.isError(result)
    ? { status: "refused", message: result.message }
    : result.value;

/** One dialog's publish: review, send once, and say what became of it. */
export function usePublication(
  kind: LegalDocumentKind,
  draft: DraftWriter,
  onDone: () => void,
) {
  const [publication, setPublication] = useState<Publication>({
    step: "preparing",
  });

  const review = useCallback(
    async (notice?: string) => {
      const next = await prepare(kind, draft).catch(
        (): Publication => ({ step: "blocked", notice: NOT_SAVED }),
      );
      setPublication(next.step === "review" ? { ...next, notice } : next);
    },
    [kind, draft],
  );

  useEffect(() => {
    void review();
  }, [review]);

  async function settle(
    reviewed: Review,
    attempt: PublicationAttempt,
    send: typeof publishLegalDraftAction,
  ) {
    const outcome: PublicationOutcome = await draft
      .write(async () => answered(await send(kind, attempt)))
      .catch((): PublicationOutcome => ({ status: "unknown" }));

    const again = (notice: string) =>
      setPublication({ step: "review", review: reviewed, notice });
    switch (outcome.status) {
      case "published":
        // This attempt's number: a later publish may have followed a lost answer.
        toast.success(`Published v${attempt.publishedNumber + 1}`);
        return onDone();
      case "overtaken":
        return setPublication({
          step: "blocked",
          notice: `v${outcome.number} was published from somewhere else, so your publish did not go through. Close this and review the draft again.`,
        });
      case "changed":
        setPublication({ step: "preparing" });
        return review(
          "The document changed since you reviewed it, so nothing was published. Review it again.",
        );
      case "unconfirmed":
        return again(
          "The server has not confirmed the publish, and nothing new is published yet. Trying again cannot publish it twice.",
        );
      case "refused":
        return again(outcome.message);
      case "unknown":
        return setPublication({ step: "unknown", review: reviewed, attempt });
    }
  }

  function publish({ change, effectiveAt }: Choice) {
    if (publication.step !== "review" || publication.busy) return;
    const { version, publishedNumber, markdown } = publication.review;
    setPublication({ ...publication, notice: undefined, busy: true });
    void settle(
      publication.review,
      { change, effectiveAt, version, publishedNumber, markdown },
      publishLegalDraftAction,
    );
  }

  function check() {
    if (publication.step !== "unknown" || publication.busy) return;
    setPublication({ ...publication, busy: true });
    void settle(
      publication.review,
      publication.attempt,
      checkPublicationAction,
    );
  }

  return { publication, publish, check };
}
