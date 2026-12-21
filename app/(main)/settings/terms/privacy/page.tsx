import { notFound } from "next/navigation";
import { requireLegalApi } from "@/features/legal/shared/require-legal-api.server";
import { PrivacyNoticeView } from "@/features/legal/ui/privacy-notice-view";
import { Result } from "@/lib/result";

export const metadata = { title: "Privacy notice" };

export default async function PrivacyNoticePage() {
  const api = await requireLegalApi();
  if (Result.isError(api)) notFound();
  return (
    <PrivacyNoticeView read={await api.value.legal.getPublished("privacy")} />
  );
}
