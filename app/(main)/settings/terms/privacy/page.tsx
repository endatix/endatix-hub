import { notFound } from "next/navigation";
import { EndatixApi } from "@/lib/endatix-api";
import { termsAcceptanceEnabled } from "@/lib/feature-flags/flags";
import { formatEffectiveDate } from "@/features/legal/ui/format-effective-date";
import { LegalMarkdown } from "@/features/legal/ui/legal-markdown";

export const metadata = { title: "Privacy notice" };

export default async function PrivacyNoticePage() {
  if (!(await termsAcceptanceEnabled())) notFound();
  const privacy = await new EndatixApi().legal.getPublished("privacy");
  if (!privacy.success)
    return (
      <p role="status" className="text-muted-foreground">
        The Privacy notice is temporarily unavailable. Try again.
      </p>
    );

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          Privacy notice
        </h1>
        <p className="text-muted-foreground">
          Version {privacy.data.number} · Takes effect on{" "}
          {formatEffectiveDate(privacy.data.effectiveAt)}
        </p>
      </header>
      <LegalMarkdown text={privacy.data.markdown} />
    </div>
  );
}
