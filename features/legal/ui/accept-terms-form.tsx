"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { acceptTerms } from "../terms.actions";

const STALE =
  "The Terms changed while you were reading. Review the current version and accept it.";

interface AcceptTermsFormProps {
  /** The Terms version on screen; the acceptance names it. */
  number: number;
  returnUrl: string;
}

/** No checkbox (R8-12): the Terms text carries the authority sentence. */
export function AcceptTermsForm({
  number,
  returnUrl,
}: Readonly<AcceptTermsFormProps>) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const accept = () =>
    startTransition(async () => {
      setMessage(null);
      const result = await acceptTerms({ number, returnUrl });
      if (result.status === "stale") {
        setMessage(STALE);
        router.refresh();
        return;
      }
      setMessage(result.message);
    });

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
