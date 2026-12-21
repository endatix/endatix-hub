import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { loadTermsReview } from "@/features/legal/terms-review.server";
import { TermsReviewView } from "@/features/legal/ui/terms-review-view";
import { workspaceDestination } from "@/lib/routes/workspace-destination";

export const metadata = { title: "Terms" };

export default async function TermsReviewPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ returnUrl?: string }> }>) {
  const session = await auth();
  const { requireHubAccess } = await authorization(session);
  await requireHubAccess();

  const review = await loadTermsReview(session?.accessToken ?? "");
  if (review.state === "off") notFound();
  if (review.state === "unavailable")
    return (
      <p role="status" className="text-muted-foreground">
        {review.message}
      </p>
    );

  const { returnUrl } = await searchParams;
  return (
    <TermsReviewView
      terms={review.terms}
      action={review.action}
      returnUrl={workspaceDestination(returnUrl)}
    />
  );
}
