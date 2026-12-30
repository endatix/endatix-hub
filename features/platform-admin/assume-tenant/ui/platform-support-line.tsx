"use client";

import Link from "next/link";
import { useTransition } from "react";
import { ShieldAlert } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Result, type ResultType } from "@/lib/result";
import "./platform-support-line.css";

interface PlatformSupportLineProps {
  /** Absent until the tenant name streams in, or if it could not be read. */
  tenantName?: string;
  /** Resolves only on failure — a successful exit redirects. */
  exitAction: () => Promise<ResultType<unknown>>;
}

/** The Admin area's one-line form of the support banner. It cannot be closed. */
export function PlatformSupportLine({
  tenantName,
  exitAction,
}: Readonly<PlatformSupportLineProps>) {
  const [isEnding, startEnding] = useTransition();

  const end = () =>
    startEnding(async () => {
      const result = await exitAction();
      if (Result.isError(result)) {
        toast.error(result.message || "Failed to end the support session");
      }
    });

  return (
    <Alert
      variant="warning"
      className="sticky top-0 z-50 flex items-center gap-2 rounded-none border-x-0 py-2"
      data-slot="platform-support-line"
    >
      <ShieldAlert aria-hidden="true" className="shrink-0" />
      <AlertTitle className="min-h-0 min-w-0 flex-1 truncate">
        {tenantName
          ? `Support session open: ${tenantName}`
          : "Support session open"}
      </AlertTitle>
      <Button asChild variant="outline" size="sm">
        <Link href="/forms">Open</Link>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isEnding}
        onClick={end}
      >
        {isEnding ? "Ending…" : "End"}
      </Button>
    </Alert>
  );
}
