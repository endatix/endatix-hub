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

type Params = Promise<{ formId: string; reviewId: string }>;

async function reviewerToken(returnUrl: string) {
  const session = await auth();
  if (!session?.user?.id || session.error || !session.accessToken) {
    redirect(`${SIGNIN_PATH}?${RETURN_URL_PARAM}=${encodeURIComponent(returnUrl)}`);
  }
  const access = await authorization(session);
  await access.requireAllPermissions([Permissions.Access.Hub, Permissions.Forms.View]);
  return session.accessToken;
}

export default async function DraftReviewPage({
  params,
}: Readonly<{ params: Params }>) {
  const route = reviewRouteSchema.safeParse(await params);
  if (!route.success) notFound();
  const { formId, reviewId } = route.data;
  const token = await reviewerToken(formRoutes.draftReview(formId, reviewId));
  const review = await readDraftReview(route.data, token);
  return <DraftReview review={review} />;
}
