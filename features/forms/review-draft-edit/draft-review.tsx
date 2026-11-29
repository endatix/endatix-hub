import { ErrorPage } from "@/components/error-handling/error-page/error-page";
import type { Review } from "./review";

type Pending = Extract<Review, { status: "pending" }>;

export function DraftReview({ review, children }: Readonly<React.PropsWithChildren<{ review: Review | null }>>) {
  if (!review) {
    return (
      <ErrorPage
        title="Review unavailable"
        message="Check the link, your account, and whether this instance supports draft reviews."
      />
    );
  }
  if (review.status === "pending") return <PendingReview review={review}>{children}</PendingReview>;
  const message = "version" in review
    ? `Form ${review.formId}: ${review.status} at Version ${review.version}.`
    : "Request a new review against the current draft.";
  return (
    <>
      <h1>Review {review.status}</h1>
      <p>{message}</p>
    </>
  );
}

function PendingReview({ review, children }: Readonly<React.PropsWithChildren<{ review: Pending }>>) {
  return (
    <>
      <ReviewHeading review={review} />
      <section>
        <h2>Proposed operations, in order</h2>
        <pre className="overflow-auto rounded border p-4 break-all whitespace-pre-wrap">
          {review.operationsJson}
        </pre>
      </section>
      <section><h2>Findings</h2><Findings findings={review.findings} /></section>
      {children ?? <p>This view is read-only. Opening it does not save a draft edit.</p>}
    </>
  );
}

function ReviewHeading({ review }: Readonly<{ review: Pending }>) {
  return <>
    <h1 className="text-2xl font-semibold">Review draft edit: {review.formName}</h1>
    <p>Form {review.formId} · Draft Version {review.baseVersion} · Expires{" "}
      <time dateTime={review.expiresAt}>{review.expiresAt}</time>
    </p>
  </>;
}

function Findings({ findings }: Readonly<Pick<Pending, "findings">>) {
  if (!findings.length) return <p>No findings.</p>;
  return <ol className="list-decimal pl-6">
    {findings.map((f, index) => (
      <li key={`${index}:${f.ruleId}`}>{f.severity}: {f.message} <code>{f.ruleId} {f.pointer}</code></li>
    ))}
  </ol>;
}
