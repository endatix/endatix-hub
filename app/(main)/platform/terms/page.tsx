import { renderLegalDraftPage } from "../_components/render-legal-draft-page";

export const metadata = { title: "Admin · Terms of Service" };

export default function PlatformTermsPage() {
  return renderLegalDraftPage("terms");
}
