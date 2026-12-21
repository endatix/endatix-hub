"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Result } from "@/lib/result";
import { isTermsStale } from "../../shared/terms-result";
import { acceptTerms } from "../accept-terms.action";

// A redirect after acceptance is not a rejection, so it never lands here.
const UNREACHABLE =
  "The acceptance did not go through. Check your connection and try again.";
const STALE =
  "The Terms changed while you were reading. Review the current version and accept it.";

interface AcceptTermsFormProps {
  /** The Terms version on screen; the acceptance names it. */
  number: number;
  returnUrl: string;
}

/** No checkbox (R8-12): the Terms text carries the authority sentence. */
export function AcceptTermsForm(props: Readonly<AcceptTermsFormProps>) {
  const { message, isPending, accept } = useAcceptTerms(props);
  return (
    <div className="grid gap-3">
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <Button
        type="button"
        className="justify-self-start"
        disabled={isPending}
        onClick={accept}
      >
        {isPending ? "Accepting…" : "Accept for your organization"}
      </Button>
    </div>
  );
}

/** A stale version keeps its message across the server refresh that shows the current one. */
function useAcceptTerms({ number, returnUrl }: AcceptTermsFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const accept = () =>
    startTransition(async () => {
      setMessage(null);
      const result = await acceptTerms({ number, returnUrl }).catch(() => null);
      if (result === null) return setMessage(UNREACHABLE);
      if (!Result.isError(result)) return;
      setMessage(isTermsStale(result) ? STALE : result.message);
    });
  return { message, isPending, accept };
}
