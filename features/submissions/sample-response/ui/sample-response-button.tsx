"use client";

import { Spinner } from "@/components/loaders/spinner";
import { useEndatixConfig } from "@/components/providers/endatix-config-provider";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { TelemetryLogger } from "@/features/telemetry";
import { Result, toActionFailure } from "@/lib/result";
import { formRoutes } from "@/lib/routes/form-routes";
import { FlaskConical } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addSampleResponse } from "../add-sample-response";
import {
  FORM_TAKES_NO_RESPONSES,
  SAMPLE_FAILED,
} from "../sample-response-messages";

type SampleResponseButtonProps = Readonly<{
  formId: string;
  isFormOn: boolean;
  /** Who else gets the response, said before the click. */
  webhookNotice?: string;
}>;

/** Says only what kind of error it was: its message can hold the form's own text. */
function reportFailure(cause: unknown): Result<string> {
  const failure = toActionFailure<string>(SAMPLE_FAILED)(cause); // throws a redirect on
  const failureKind = cause instanceof Error ? cause.name : "unknown";
  TelemetryLogger.error("Failed to build a sample response", undefined, {
    failureKind,
  });
  return failure;
}

function useSampleResponse(formId: string) {
  const router = useRouter();
  const { extensionsEnabled } = useEndatixConfig();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const add = () => {
    if (isPending) return;
    setError(null);
    startTransition(async () => {
      const result = await addSampleResponse(formId, extensionsEnabled).catch(
        reportFailure,
      );
      if (Result.isError(result)) {
        setError(result.message);
        return;
      }
      const href = formRoutes.submission(formId, result.value);
      toast.success({
        title: "Sample response added",
        description: "It is marked as a test.",
        action: { label: "View", onClick: () => router.push(href) },
      });
    });
  };

  return { error, isPending, add };
}

/** One click adds a test response with made-up answers, so an author sees what responses look like. */
export function SampleResponseButton({
  formId,
  isFormOn,
  webhookNotice,
}: SampleResponseButtonProps) {
  const { error, isPending, add } = useSampleResponse(formId);
  const note = isFormOn ? webhookNotice : FORM_TAKES_NO_RESPONSES;

  return (
    <div className="flex max-w-sm flex-col gap-1 sm:items-end sm:text-right">
      {/* Not `disabled` while adding: that would drop the keyboard focus. */}
      <Button
        variant="outline"
        disabled={!isFormOn}
        aria-disabled={isPending || undefined}
        aria-describedby={note ? "sample-response-note" : undefined}
        className="self-start aria-disabled:opacity-50 sm:self-end"
        onClick={add}
      >
        {isPending ? <Spinner /> : <FlaskConical />}
        {isPending ? "Adding…" : "Add sample response"}
      </Button>
      {note ? (
        <p id="sample-response-note" className="text-sm text-muted-foreground">
          {note}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
