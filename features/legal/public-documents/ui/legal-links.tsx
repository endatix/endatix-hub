import { TextLink } from "@/components/common/text-link";
import { readLegalLinks } from "../read-legal-links.server";

/** The Terms and Privacy links under the sign-in pages. */
export async function LegalLinks() {
  const { terms, privacy } = await readLegalLinks();
  if (!terms && !privacy) return null;

  return (
    <nav
      aria-label="Legal"
      className="flex justify-center gap-4 text-sm text-muted-foreground"
    >
      {terms ? (
        <TextLink href={terms} external>
          Terms of Use
        </TextLink>
      ) : null}
      {privacy ? (
        <TextLink href={privacy} external>
          Privacy notice
        </TextLink>
      ) : null}
    </nav>
  );
}
