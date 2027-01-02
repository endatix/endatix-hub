import { cache } from "react";
import { getBrand } from "@/lib/branding/server";
import { saasManagementFlag } from "@/lib/feature-flags/flags";
import { readPublished } from "../shared/read-published.server";
import { withBasePath } from "@/lib/hosting/base-path";
import { ApiErrorType } from "@/lib/endatix-api/shared/api-result";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import { PRIVACY_PATH, TERMS_PATH } from "../ui/terms-paths";

export interface LegalLinks {
  terms?: string;
  privacy?: string;
}

/**
 * Where "Terms of Use" and "Privacy notice" lead on a signed-out page: the
 * published document's page, else the brand pack's link, else nothing. A failed
 * read keeps the page, which says it is unavailable: never another document.
 * Only the SaaS add-on publishes, so without it nothing is read.
 */
export const readLegalLinks = cache(async (): Promise<LegalLinks> => {
  const addOn = await saasManagementFlag();
  const [brand, terms, privacy] = await Promise.all([
    getBrand(),
    addOn ? publishedPath("terms", TERMS_PATH) : undefined,
    addOn ? publishedPath("privacy", PRIVACY_PATH) : undefined,
  ]);
  const links: LegalLinks = {};
  const termsHref = terms ?? brand.links.terms;
  const privacyHref = privacy ?? brand.links.privacy;
  if (termsHref) links.terms = termsHref;
  if (privacyHref) links.privacy = privacyHref;
  return links;
});

async function publishedPath(
  kind: LegalDocumentKind,
  path: string,
): Promise<string | undefined> {
  const read = await readPublished(kind);
  const unpublished =
    !read.success && read.error.type === ApiErrorType.NotFoundError;
  return unpublished ? undefined : withBasePath(path);
}
