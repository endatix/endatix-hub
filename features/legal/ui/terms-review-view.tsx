import Link from "next/link";
import type { Route } from "next";
import type { PublishedLegalDocument } from "@/lib/endatix-api/legal/types";
import type { TermsReviewAction } from "../terms-review.server";
import { AcceptTermsForm } from "./accept-terms-form";
import { formatEffectiveDate } from "./format-effective-date";
import { LegalMarkdown } from "./legal-markdown";
import { PRIVACY_NOTICE_PATH } from "./terms-paths";

interface TermsReviewViewProps {
  terms: PublishedLegalDocument;
  action: TermsReviewAction;
  returnUrl: Route;
}

export function TermsReviewView({
  terms,
  action,
  returnUrl,
}: Readonly<TermsReviewViewProps>) {
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Terms</h1>
        <p className="text-muted-foreground">
          Version {terms.number} · Takes effect on{" "}
          {formatEffectiveDate(terms.effectiveAt)}
        </p>
        <Link
          href={PRIVACY_NOTICE_PATH}
          target="_blank"
          className="text-sm text-primary underline"
        >
          Read the Privacy notice (opens in a new tab)
        </Link>
      </header>
      <section
        aria-label="Terms text"
        tabIndex={0}
        className="max-h-[60dvh] overflow-y-auto rounded-lg border bg-card p-6 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <LegalMarkdown text={terms.markdown} />
      </section>
      <ReviewAction
        action={action}
        number={terms.number}
        returnUrl={returnUrl}
      />
    </div>
  );
}

function ReviewAction({
  action,
  number,
  returnUrl,
}: Readonly<{ action: TermsReviewAction; number: number; returnUrl: Route }>) {
  if (action === "accept")
    return <AcceptTermsForm number={number} returnUrl={returnUrl} />;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {action === "accepted"
        ? "Your organization has nothing to accept."
        : "Only an organization admin can accept the Terms."}{" "}
      <Link href={returnUrl} className="text-primary underline">
        Back to work
      </Link>
    </p>
  );
}
