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
  /** Someone else made this same draft live first; `number` is its version. */
  | { step: "alreadyLive"; number?: number | null }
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
  /** This page started the publication, or may have. */
  isOwn?: boolean;
};

export const FAILED = "Publishing did not finish. Try again.";

const versionName = (number?: string | number | null) =>
  number ? `v${number}` : "The draft";

export const liveName = ({ definitionNumber }: FormPublication) =>
  versionName(definitionNumber);

/** A new form's first publish makes v2, which would say nothing to its author. */
export function liveTitle(view: Receipt) {
  if (view.step === "alreadyLive") return `${versionName(view.number)} is live`;
  return view.isFirst ? "Your form is live" : `${liveName(view.run)} is live`;
}

/** Whether a publication made the survey of `draft` live after that draft was read. */
export const isLiveSince = (draft: FormDraft, head: FormDraft) =>
  head.contentHash === draft.contentHash &&
  !head.hasUnpublishedChanges &&
  head.activeNumber !== draft.activeNumber;

type Receipt = PublishView & { step: "live" | "alreadyLive" };

/** It tells what respondents get now, also when the draft moves on. */
const isReceipt = (view: PublishView): view is Receipt =>
  view.step === "live" || view.step === "alreadyLive";

/** The author has nothing left to do: an ending to tell without interrupting them. */
export const isDone = (view: PublishView): view is Receipt =>
  isReceipt(view) &&
  (view.step === "alreadyLive" || view.run.status !== "failed");

/** The author published the form for the first time, so they may still have to say who can open it. */
export const isOwnFirst = (view: PublishView) =>
  view.step === "live" && !!view.isFirst && !!view.isOwn;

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
  if (view.step === "publishing" || isReceipt(view)) return false;
  return view.step === "review" || !("draft" in view);
}
