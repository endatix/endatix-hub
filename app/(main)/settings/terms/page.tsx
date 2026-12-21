import { notFound } from "next/navigation";
import { loadTermsReview } from "@/features/legal/review-terms/load-terms-review.server";
import { TermsReviewView } from "@/features/legal/review-terms/ui/terms-review-view";
import { workspaceDestination } from "@/lib/routes/workspace-destination";

export const metadata = { title: "Terms" };

export default async function TermsReviewPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ returnUrl?: string }> }>) {
  const review = await loadTermsReview();
  if (review.state === "off") notFound();
  if (review.state === "unavailable")
    return <p className="text-muted-foreground">{review.message}</p>;

  const { returnUrl } = await searchParams;
  return (
    <TermsReviewView
      terms={review.terms}
      action={review.action}
      returnUrl={workspaceDestination(returnUrl)}
    />
  );
}
