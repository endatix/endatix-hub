"use client";

import { useState } from "react";
import { TextLink } from "@/components/common/text-link";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { LegalMarkdown } from "../../ui/legal-markdown";

const FIELD_ID = "acceptedTermsNumber";

interface AgreeToTermsProps {
  terms: { number: number; markdown: string };
  productName: string;
  /** Absolute, or a path with the base path; no link without one. */
  privacyHref?: string;
}

/**
 * The required "I agree to the Terms" box of a form. It submits the number of the
 * version shown here as `acceptedTermsNumber`, so a newer one is never agreed to
 * unseen: it arrives unticked, with its text open.
 */
export function AgreeToTerms({
  terms,
  productName,
  privacyHref,
}: Readonly<AgreeToTermsProps>) {
  const [firstShown] = useState(terms.number);

  return (
    <div className="grid gap-2 text-sm">
      <div className="flex items-start gap-2">
        <Checkbox
          key={terms.number}
          id={FIELD_ID}
          name={FIELD_ID}
          value={String(terms.number)}
          required
          className="mt-0.5"
        />
        <Label htmlFor={FIELD_ID} className="leading-snug">
          I agree to the {productName} Terms of Use (version {terms.number})
        </Label>
      </div>
      <details key={terms.number} open={terms.number !== firstShown}>
        <summary className="cursor-pointer font-medium text-primary underline-offset-4 hover:underline">
          Read the Terms of Use
        </summary>
        <div className="mt-2 max-h-56 overflow-y-auto rounded-md border bg-background p-3 text-left">
          <LegalMarkdown text={terms.markdown} />
        </div>
      </details>
      {privacyHref ? (
        <p>
          <TextLink href={privacyHref} external>
            Read the Privacy notice
          </TextLink>
        </p>
      ) : null}
    </div>
  );
}
