import Link from "next/link";
import type { Route } from "next";
import type { PublishedLegalDocument } from "@/lib/endatix-api/legal/types";
import type { TermsReviewAction } from "../load-terms-review.server";
import { LegalDocumentHeader } from "../../ui/legal-document-header";
import { LegalMarkdown } from "../../ui/legal-markdown";
import { PRIVACY_NOTICE_PATH } from "../../ui/terms-paths";
import { AcceptTermsForm } from "./accept-terms-form";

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
      <LegalDocumentHeader title="Terms" {...terms}>
        <PrivacyNoticeLink />
      </LegalDocumentHeader>
      <TermsText markdown={terms.markdown} />
      <ReviewAction
        action={action}
        number={terms.number}
        returnUrl={returnUrl}
      />
    </div>
  );
}

function PrivacyNoticeLink() {
  return (
    <Link
      href={PRIVACY_NOTICE_PATH}
      target="_blank"
      className="text-sm text-primary underline"
    >
      Read the Privacy notice (opens in a new tab)
    </Link>
  );
}

/** Focusable, so a keyboard user can scroll long Terms. */
function TermsText({ markdown }: Readonly<{ markdown: string }>) {
  return (
    <section
      aria-label="Terms text"
      tabIndex={0}
      className="max-h-[60dvh] overflow-y-auto rounded-lg border bg-card p-6 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <LegalMarkdown text={markdown} />
    </section>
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
