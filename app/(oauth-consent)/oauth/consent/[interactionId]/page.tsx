import { ReviewApplication } from "@/features/auth/approve-application/review-application";

export default async function ConsentPage({ params }: Readonly<{ params: Promise<{ interactionId: string }> }>) {
  return <ReviewApplication id={(await params).interactionId} />;
}
