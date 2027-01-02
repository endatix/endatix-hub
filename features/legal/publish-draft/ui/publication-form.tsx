import { useState } from "react";
import { TextDiff } from "@/components/text-diff/text-diff";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import type {
  LegalChange,
  LegalDocumentKind,
} from "@/lib/endatix-api/legal/types";
import { ConfirmWordField } from "../../ui/confirm-word-field";
import { dayStart, effectiveDays } from "../effective-days";
import { publishAudience } from "./publish-audience";
import { ChangeKindField, EffectiveDayField } from "./publication-fields";
import type { Choice, Review } from "./use-publication";

const TERMS_WORD = "Terms";

function dateHint(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return `A material change to published Terms needs at least 30 days' notice. Starts at midnight, your time (${zone}).`;
}

/** When a change that needs no notice starts: at once, or with the version already waiting. */
function startsNote(review: Review): string {
  const scheduled = Date.parse(review.currentEffectiveAt ?? "") > Date.now();
  return scheduled
    ? `Takes effect together with v${review.publishedNumber}.`
    : "Takes effect at once.";
}

function choiceOf(
  change: LegalChange | undefined,
  day: string,
): Choice | undefined {
  if (!change) return undefined;
  return { change, effectiveAt: day ? dayStart(day).toISOString() : undefined };
}

function usePublicationForm(kind: LegalDocumentKind, review: Review) {
  const first = review.publishedNumber === 0;
  // A first version is new to everyone, so there is nothing to ask.
  const [change, setChange] = useState<LegalChange | undefined>(
    first ? "material" : undefined,
  );
  const [day, setDay] = useState("");
  const [word, setWord] = useState("");
  const needsNotice = kind === "terms" && change === "material" && !first;
  const [now] = useState(() => new Date());
  const days = effectiveDays({
    now,
    needsNotice,
    currentEffectiveAt: review.currentEffectiveAt,
  });
  // A day typed for a material change is not sent once the change needs no notice.
  const sentDay = needsNotice ? day : "";
  const dayAllowed = needsNotice ? day >= days.min && day <= days.max : true;
  const confirmed = kind !== "terms" || word.trim() === TERMS_WORD;

  return {
    first,
    change,
    day,
    word,
    days,
    needsNotice,
    setChange,
    setDay,
    setWord,
    choice: dayAllowed && confirmed ? choiceOf(change, sentDay) : undefined,
  };
}

export function PublicationForm({
  kind,
  review,
  busy,
  onPublish,
  onCancel,
}: Readonly<{
  kind: LegalDocumentKind;
  review: Review;
  busy: boolean;
  onPublish: (choice: Choice) => void;
  onCancel: () => void;
}>) {
  const form = usePublicationForm(kind, review);
  const next = review.publishedNumber + 1;
  return (
    <div className="space-y-4">
      {!form.first && (
        <>
          <TextDiff
            before={review.before}
            after={review.markdown}
            beforeLabel={`v${review.publishedNumber}`}
            afterLabel={`v${next}`}
            aria-label={`What changed since v${review.publishedNumber}`}
          />
          <ChangeKindField value={form.change} onChange={form.setChange} />
        </>
      )}
      {form.change && (
        <p className="text-sm">
          {publishAudience(kind, form.change, form.first)}
        </p>
      )}
      {!form.first && form.change && !form.needsNotice && (
        <p className="text-sm text-muted-foreground">{startsNote(review)}</p>
      )}
      {form.needsNotice && (
        <EffectiveDayField
          value={form.day}
          days={form.days}
          hint={dateHint()}
          onChange={form.setDay}
        />
      )}
      {kind === "terms" && (
        <ConfirmWordField
          word={TERMS_WORD}
          value={form.word}
          disabled={busy}
          onChange={form.setWord}
        />
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="button"
          disabled={busy || !form.choice}
          onClick={() => form.choice && onPublish(form.choice)}
        >
          {busy ? "Publishing…" : `Publish v${next}`}
        </Button>
      </DialogFooter>
    </div>
  );
}
