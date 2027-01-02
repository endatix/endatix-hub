import { getBrand } from "@/lib/branding/server";
import { readLegalLinks } from "../../public-documents/read-legal-links.server";
import { LegalMarkdown } from "../../ui/legal-markdown";
import { readRequiredTerms } from "../read-required-terms.server";
import { AgreeToTerms } from "./agree-to-terms";

/** A public form's Terms box; nothing while the Terms are not Required. */
export async function RequiredTerms() {
  const [brand, terms, links] = await Promise.all([
    getBrand(),
    readRequiredTerms(),
    readLegalLinks(),
  ]);
  if (terms === "unreadable")
    return (
      <p role="status" className="text-sm text-muted-foreground">
        We couldn&apos;t load the Terms of Use. Reload the page before sending
        the form.
      </p>
    );
  return terms ? (
    <AgreeToTerms
      number={terms.number}
      productName={brand.name}
      privacyHref={links.privacy}
    >
      <LegalMarkdown text={terms.markdown} />
    </AgreeToTerms>
  ) : null;
}
