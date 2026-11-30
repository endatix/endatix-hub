import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import {
  RETURN_URL_PARAM,
  SIGNIN_PATH,
} from "@/features/auth/infrastructure/auth-constants";
import { readDraftReview } from "@/features/forms/review-draft-edit/read-review.server";
import { reviewRouteSchema } from "@/features/forms/review-draft-edit/review";
import { DraftReview } from "@/features/forms/review-draft-edit/draft-review";
import { formRoutes } from "@/lib/routes/form-routes";
import { headers } from "next/headers";
import { reviewer } from "@/features/forms/review-draft-edit/consent.server";
import { consentTrust } from "@/features/forms/review-draft-edit/review-assertion.server";
import { confirmDisplayedReview } from "@/features/forms/review-draft-edit/confirm.server";
import { ConfirmButton } from "@/features/forms/review-draft-edit/confirm-button";

type Params = Promise<{ formId: string; reviewId: string }>;

async function reviewerSession(returnUrl: string) {
  const session = await auth();
  if (!session?.user?.id || session.error || !session.accessToken) {
    redirect(`${SIGNIN_PATH}?${RETURN_URL_PARAM}=${encodeURIComponent(returnUrl)}`);
  }
  const access = await authorization(session);
  await access.requireAllPermissions([Permissions.Access.Hub, Permissions.Forms.View]);
  return session;
}

export default async function DraftReviewPage({
  params,
}: Readonly<{ params: Params }>) {
  const route = reviewRouteSchema.safeParse(await params);
  if (!route.success) notFound();
  const { formId, reviewId } = route.data;
  const session = await reviewerSession(formRoutes.draftReview(formId, reviewId));
  const { review } = await readDraftReview(route.data, session.accessToken!);
  if (review?.status !== "pending" || !await consentTrust()) return <DraftReview review={review} />;
  const openedBy = await reviewer(session, await headers());
  if (!openedBy) return <DraftReview review={review} />;
  const { baseVersion, binding, expiresAt } = review;
  const displayed = { formId, reviewId, openedBy, baseVersion, binding, expiresAt };
  // Next encrypts the server closure; never bind the signing key or bearer into the page.
  async function confirm() {
    "use server";
    return confirmDisplayedReview(displayed);
  }
  return <DraftReview review={review}><ConfirmButton confirm={confirm} /></DraftReview>;
}
