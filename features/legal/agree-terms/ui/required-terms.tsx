import { getBrand } from "@/lib/branding/server";
import { readLegalLinks } from "../../public-documents/read-legal-links.server";
import { readRequiredTerms } from "../read-required-terms.server";
import { AgreeToTerms } from "./agree-to-terms";

/** A public form's Terms box; nothing while the Terms are not Required. */
export async function RequiredTerms() {
  const [brand, terms, links] = await Promise.all([
    getBrand(),
    readRequiredTerms(),
    readLegalLinks(),
  ]);
  return terms ? (
    <AgreeToTerms
      terms={terms}
      productName={brand.name}
      privacyHref={links.privacy}
    />
  ) : null;
}
