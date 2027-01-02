import { renderLegalDraftPage } from "@/features/legal/ui/render-legal-draft-page";

export const metadata = { title: "Admin · Privacy notice" };

export default function PlatformPrivacyPage() {
  return renderLegalDraftPage("privacy");
}
