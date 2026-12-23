import { sameObservation } from "@/lib/endatix-api/forms/draft-observation";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  FormPublication,
  PublicationFinding,
} from "@/lib/endatix-api/forms/publication-types";
import type { PublishOutcome } from "./publish-draft";

type PublishStep =
  | { step: "confirm" }
  | { step: "publishing"; status?: FormPublication["status"] }
  | { step: "review"; draft: FormDraft; findings: PublicationFinding[] }
  | {
      step: "live";
      run: FormPublication;
      note?: string;
      /** The version carries the note; otherwise another start may have made it. */
      isNoteSaved?: boolean;
      /** Nobody had published the form before. */
      isFirst?: boolean;
    }
  /** Another publication ended; it held a different saved draft than `draft`. */
  | { step: "overtaken"; run: FormPublication; draft: FormDraft }
  /** `unconfirmed` may be live or still running. `draft` is the one it tried to publish. */
  | {
      step: "unconfirmed" | "failed";
      message: string;
      draft?: FormDraft;
      /** This page is older than the Hub: trying again needs a reload. */
      isHubUpdated?: boolean;
    };

export type PublishView = PublishStep & {
  /** The end of a publication that was running when the dialog opened: the author was not asked about `draft`. */
  isFollowed?: boolean;
};

export const FAILED = "Publishing did not finish. Try again.";

export const liveName = ({ definitionNumber }: FormPublication) =>
  definitionNumber ? `v${definitionNumber}` : "The draft";

/** A new form's first publish makes v2, which would say nothing to its author. */
export const liveTitle = ({ run, isFirst }: PublishView & { step: "live" }) =>
  isFirst ? "Your form is live" : `${liveName(run)} is live`;

/** What stops a publish until the author fixes or accepts it. */
export const findingsToReview = ({ findings }: FormPublication) =>
  (findings?.findings ?? []).filter(
    ({ blocking, requiresAck }) => blocking || requiresAck,
  );

function endedView(run: FormPublication, draft: FormDraft): PublishView {
  const { draftVersion: version, baselineToken } = run;
  if (!sameObservation({ version, baselineToken }, draft))
    return { step: "overtaken", run, draft };
  if (run.committedAt || run.outcome === "unchanged")
    return { step: "live", run };
  const findings = findingsToReview(run);
  if (run.status === "refused" && findings.length > 0)
    return { step: "review", draft, findings };
  return { step: "failed", message: run.failureReason ?? FAILED, draft };
}

export function viewAfter(
  outcome: Exclude<PublishOutcome, { kind: "stale" }>,
  draft: FormDraft,
  note?: string,
  isFirst = false,
): PublishView {
  if (outcome.kind === "ended") {
    const view = endedView(outcome.run, draft);
    if (view.step !== "live") return view;
    const isNew = outcome.run.outcome !== "unchanged";
    const isNoteSaved = isNew && !!outcome.startedHere;
    return { ...view, note, isNoteSaved, isFirst: isFirst && isNew };
  }
  const { kind: step, ...reason } = outcome;
  return { step, ...reason, draft };
}

export const proofsOf = (accepted: PublicationFinding[]) =>
  accepted.map(({ key, reviewToken }) => ({
    key,
    reviewToken: reviewToken ?? "",
  }));

/** Whether the author said yes to the draft as it is now: in the confirmation, or by trying to publish this very one. */
export function isConfirmed(
  view: PublishView,
  saved: FormDraft,
  isUnsaved: boolean,
) {
  if (view.step === "confirm") return true;
  if (view.isFollowed) return false;
  const tried = "draft" in view ? view.draft : undefined;
  return !isUnsaved && !!tried && sameObservation(tried, saved);
}

/** It asks about the draft as it was, which a conflict ends. */
export function asksAboutSavedDraft(view: PublishView) {
  if (view.step === "publishing" || view.step === "live") return false;
  return view.step === "review" || !("draft" in view);
}
