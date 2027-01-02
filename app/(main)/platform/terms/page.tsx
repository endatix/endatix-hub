import { renderLegalDraftPage } from "@/features/legal/ui/render-legal-draft-page";

export const metadata = { title: "Admin · Terms of Service" };

export default function PlatformTermsPage() {
  return renderLegalDraftPage("terms");
}
