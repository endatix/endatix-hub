"use client";

import dynamic from "next/dynamic";
import { useState, useTransition } from "react";
import { Switch } from "@/components/ui/switch";
import type { LegalDocumentDetail } from "@/lib/endatix-api/legal/types";
import { Result } from "@/lib/result";
import type { DraftWriter } from "../../shared/draft-writer";
import { setTermsRequiredAction } from "../set-required.action";

const RequireDialog = dynamic(
  () => import("./require-dialog").then((module) => module.RequireDialog),
  { ssr: false },
);

const FAILED =
  "Could not confirm the change. Reload the page to see where the switch stands.";

export function RequiredSwitch({
  draft,
  document,
  disabledReason,
}: Readonly<{
  draft: DraftWriter;
  document: LegalDocumentDetail;
  disabledReason?: string;
}>) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string>();
  const [pending, startTransition] = useTransition();
  const published = document.publishedNumber > 0;
  const reason =
    disabledReason ??
    (published ? undefined : "Publish a first version to require Terms.");

  const apply = (required: boolean) =>
    startTransition(async () => {
      setMessage(undefined);
      const outcome = await draft
        .write(async (latest) => {
          const result = await setTermsRequiredAction(required, latest.version);
          return Result.isError(result)
            ? { message: result.message }
            : result.value;
        })
        .catch(() => ({ message: FAILED }));
      setMessage(outcome.message);
      setConfirming(false);
    });

  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-2 text-sm font-medium">
        <Switch
          checked={document.required}
          disabled={pending || Boolean(reason)}
          onCheckedChange={(next) =>
            next ? setConfirming(true) : apply(false)
          }
        />
        Required
      </label>
      {reason && <p className="text-sm text-muted-foreground">{reason}</p>}
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      {confirming && (
        <RequireDialog
          pending={pending}
          onConfirm={() => apply(true)}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
